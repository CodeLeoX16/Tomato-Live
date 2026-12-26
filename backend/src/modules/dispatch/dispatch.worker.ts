import { Job, Worker } from "bullmq";
import { OfferStatus, OrderStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { bullConnection } from "../../config/redis";
import { env } from "../../config/env";
import { logger } from "../../common/logger";
import { haversineKm } from "../../common/geo";
import { findCandidateRiders } from "../riders/location.service";
import { scoreRiderCandidate } from "./dispatch.scoring";
import {
  DISPATCH_QUEUE_NAME,
  OFFER_EXPIRY_QUEUE_NAME,
  dispatchQueue,
  enqueueDispatch,
  scheduleOfferExpiry,
} from "./dispatch.queue";
import { publishOrderEvent } from "../tracking/tracking.bus";

const MAX_DISPATCH_ATTEMPTS = 100;

async function processDispatchJob(job: Job<{ orderId: string; attempt: number }>) {
  const { orderId, attempt } = job.data;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { restaurant: true },
  });

  if (!order || order.status !== OrderStatus.READY || order.riderId) {
    return;
  }

  const now = new Date();

  // Already has an active unexpired offer
  const activeOffer = await prisma.dispatchOffer.findFirst({
    where: {
      orderId,
      status: OfferStatus.OFFERED,
      expiresAt: { gt: now },
    },
  });
  if (activeOffer) return;

  const triedOffers = await prisma.dispatchOffer.findMany({
    where: { orderId },
    select: { riderId: true },
  });
  const triedRiderIds = new Set(triedOffers.map((o) => o.riderId));

  const candidates = await findCandidateRiders(
    order.restaurant.lat,
    order.restaurant.lng,
    env.DISPATCH_RADIUS_KM
  );

  const pendingReadyOrders = await prisma.order.count({
    where: { status: OrderStatus.READY, riderId: null },
  });

  const riderIds = candidates
    .map((c) => c.riderId)
    .filter((id) => !triedRiderIds.has(id));

  if (riderIds.length === 0) {
    if (attempt < MAX_DISPATCH_ATTEMPTS) {
      await dispatchQueueRetry(orderId, attempt + 1);
    }
    return;
  }

  const riders = await prisma.rider.findMany({
    where: { id: { in: riderIds } },
    include: {
      orders: {
        where: {
          status: { in: [OrderStatus.ACCEPTED, OrderStatus.READY, OrderStatus.PICKED_UP] },
        },
        orderBy: { createdAt: "desc" },
        take: 2,
      },
      offers: {
        where: {
          status: OfferStatus.OFFERED,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
        include: {
          order: { select: { createdAt: true, dropoffLat: true, dropoffLng: true } },
        },
      },
    },
  });
  const riderMap = new Map(riders.map((r) => [r.id, r]));

  const ranked = candidates
    .filter((c) => !triedRiderIds.has(c.riderId))
    .map((c) => {
      const r = riderMap.get(c.riderId);
      if (!r) return null;

      const activeOrder = r.orders[0];
      const pendingOffer = r.offers[0];
      const routeOrder =
        activeOrder && pendingOffer
          ? activeOrder.createdAt > pendingOffer.createdAt
            ? activeOrder
            : pendingOffer.order
          : activeOrder ?? pendingOffer?.order;
      const evaluation = scoreRiderCandidate({
        distanceKm: c.distanceKm,
        activeLoad: r.activeLoad,
        reservedLoad: r.offers.length,
        capacity: r.capacity,
        pendingReadyOrders,
        onlineRidersCount: candidates.length,
        riderActiveOrderDropoff: routeOrder
          ? { lat: routeOrder.dropoffLat, lng: routeOrder.dropoffLng }
          : null,
        orderDropoff: { lat: order.dropoffLat, lng: order.dropoffLng },
      });

      if (!evaluation.eligible) return null;
      return { rider: r, ...evaluation };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.score - b.score);

  if (ranked.length === 0) {
    if (attempt < MAX_DISPATCH_ATTEMPTS) {
      await dispatchQueueRetry(orderId, attempt + 1);
    }
    return;
  }

  const expiresAt = new Date(Date.now() + env.OFFER_TIMEOUT_SECONDS * 1000);

  let offer: Awaited<ReturnType<typeof prisma.dispatchOffer.create>> | null = null;
  let selectedRider: (typeof ranked)[number] | undefined;
  for (const candidate of ranked) {
    const attemptResult = await prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<
        Array<{
          id: string;
          status: OrderStatus;
          riderId: string | null;
          dropoffLat: number;
          dropoffLng: number;
        }>
      >`
        SELECT id, status, "riderId", "dropoffLat", "dropoffLng"
        FROM "Order"
        WHERE id = ${orderId}
        FOR UPDATE
      `;
      const currentOrder = orderRows[0];
      if (!currentOrder || currentOrder.status !== OrderStatus.READY || currentOrder.riderId) {
        return { kind: "stop" as const };
      }

      const existingActive = await tx.dispatchOffer.findFirst({
        where: {
          orderId,
          status: OfferStatus.OFFERED,
          expiresAt: { gt: new Date() },
        },
      });
      if (existingActive) return { kind: "stop" as const };

      const riderRows = await tx.$queryRaw<
        Array<{ id: string; capacity: number; activeLoad: number }>
      >`
        SELECT id, capacity, "activeLoad"
        FROM "Rider"
        WHERE id = ${candidate.rider.id}
        FOR UPDATE
      `;
      const rider = riderRows[0];
      if (!rider) return { kind: "retry" as const };

      const reservationTime = new Date();
      const [pendingOfferCount, latestPendingOffer, activeOrders] = await Promise.all([
        tx.dispatchOffer.count({
          where: {
            riderId: rider.id,
            status: OfferStatus.OFFERED,
            expiresAt: { gt: reservationTime },
          },
        }),
        tx.dispatchOffer.findFirst({
          where: {
            riderId: rider.id,
            status: OfferStatus.OFFERED,
            expiresAt: { gt: reservationTime },
          },
          orderBy: { createdAt: "desc" },
          include: {
            order: { select: { createdAt: true, dropoffLat: true, dropoffLng: true } },
          },
        }),
        tx.order.findMany({
          where: {
            riderId: rider.id,
            status: { in: [OrderStatus.ACCEPTED, OrderStatus.READY, OrderStatus.PICKED_UP] },
          },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true, dropoffLat: true, dropoffLng: true },
        }),
      ]);
      const reservedLoad = rider.activeLoad + pendingOfferCount;
      if (reservedLoad >= rider.capacity) return { kind: "retry" as const };

      const activeOrder = activeOrders[0];
      const routeOrder =
        activeOrder && latestPendingOffer
          ? activeOrder.createdAt > latestPendingOffer.createdAt
            ? activeOrder
            : latestPendingOffer.order
          : activeOrder ?? latestPendingOffer?.order;
      if (
        routeOrder &&
        haversineKm(
          routeOrder.dropoffLat,
          routeOrder.dropoffLng,
          currentOrder.dropoffLat,
          currentOrder.dropoffLng
        ) > 2.5
      ) {
        return { kind: "retry" as const };
      }

      return {
        kind: "created" as const,
        offer: await tx.dispatchOffer.create({
          data: {
            orderId,
            riderId: rider.id,
            status: OfferStatus.OFFERED,
            score: candidate.score,
            isBatched: reservedLoad > 0,
            attempt,
            expiresAt,
          },
        }),
      };
    });

    if (attemptResult.kind === "stop") return;
    if (attemptResult.kind === "created") {
      offer = attemptResult.offer;
      selectedRider = candidate;
      break;
    }
  }

  if (!offer || !selectedRider) {
    if (attempt < MAX_DISPATCH_ATTEMPTS) {
      await dispatchQueueRetry(orderId, attempt + 1);
    }
    return;
  }

  await scheduleOfferExpiry(offer.id, orderId, selectedRider.rider.id, attempt);

  await publishOrderEvent(orderId, "dispatch.offered", {
    offerId: offer.id,
    riderId: selectedRider.rider.id,
    isBatched: offer.isBatched,
    expiresAt: expiresAt.toISOString(),
  });
}

async function dispatchQueueRetry(orderId: string, nextAttempt: number) {
  await dispatchQueue.add(
    "dispatch-order",
    { orderId, attempt: nextAttempt },
    {
      jobId: `dispatch-${orderId}-attempt-${nextAttempt}`,
      delay: 3000,
      removeOnComplete: { age: 3600, count: 5000 },
      removeOnFail: { age: 86400, count: 10000 },
    }
  );
}

async function processOfferExpiryJob(
  job: Job<{ offerId: string; orderId: string; riderId: string; attempt: number }>
) {
  const { offerId, orderId, attempt } = job.data;

  const shouldCascade = await prisma.$transaction(async (tx) => {
    const offer = await tx.dispatchOffer.findUnique({ where: { id: offerId } });
    if (!offer || offer.status !== OfferStatus.OFFERED) return false;

    await tx.dispatchOffer.update({
      where: { id: offerId },
      data: { status: OfferStatus.EXPIRED, respondedAt: new Date() },
    });

    const order = await tx.order.findUnique({ where: { id: orderId } });
    return Boolean(order && order.status === OrderStatus.READY && !order.riderId);
  });

  if (shouldCascade && attempt < MAX_DISPATCH_ATTEMPTS) {
    await enqueueDispatch(orderId, attempt + 1);
  }
}

export function startDispatchWorkers() {
  const dispatchWorker = new Worker(DISPATCH_QUEUE_NAME, processDispatchJob, {
    connection: bullConnection,
    prefix: env.BULLMQ_PREFIX,
    concurrency: 20,
  });

  const expiryWorker = new Worker(OFFER_EXPIRY_QUEUE_NAME, processOfferExpiryJob, {
    connection: bullConnection,
    prefix: env.BULLMQ_PREFIX,
    concurrency: 20,
  });

  dispatchWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Dispatch worker failed");
  });

  expiryWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Expiry worker failed");
  });

  return { dispatchWorker, expiryWorker };
}