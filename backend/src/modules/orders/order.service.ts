import { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../common/errors";
import { estimateEtaMinutes, haversineKm } from "../../common/geo";
import { assertValidTransition } from "./order.stateMachine";
import { assertCanTransitionOrder } from "./order.authorization";
import type { AuthUser } from "../../common/middleware/auth";
import { publishOrderEvent } from "../tracking/tracking.bus";

export { publishOrderEvent } from "../tracking/tracking.bus";

function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalJson(entry)])
    );
  }
  return value;
}

export async function createOrderIdempotent(params: {
  customerId: string;
  idempotencyKey: string;
  restaurantId: string;
  total: number;
  dropoffLat: number;
  dropoffLng: number;
  items: unknown[];
}) {
  const verifyReplay = (existing: NonNullable<Awaited<ReturnType<typeof prisma.order.findUnique>>>) => {
    const matchesRequest =
      existing.customerId === params.customerId &&
      existing.restaurantId === params.restaurantId &&
      existing.total === params.total &&
      existing.dropoffLat === params.dropoffLat &&
      existing.dropoffLng === params.dropoffLng &&
      JSON.stringify(canonicalJson(existing.items)) === JSON.stringify(canonicalJson(params.items));

    if (!matchesRequest) {
      throw new AppError(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "Idempotency-Key was already used for a different order request"
      );
    }
    return { order: existing, replay: true };
  };

  const existing = await prisma.order.findUnique({
    where: { idempotencyKey: params.idempotencyKey },
  });
  if (existing) return verifyReplay(existing);

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: params.restaurantId },
  });
  if (!restaurant) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", "Restaurant does not exist");
  }

  const distanceKm = haversineKm(restaurant.lat, restaurant.lng, params.dropoffLat, params.dropoffLng);
  const etaMinutes = estimateEtaMinutes(distanceKm);

  try {
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          idempotencyKey: params.idempotencyKey,
          customerId: params.customerId,
          restaurantId: restaurant.id,
          total: params.total,
          dropoffLat: params.dropoffLat,
          dropoffLng: params.dropoffLng,
          items: params.items as Prisma.InputJsonValue,
          status: OrderStatus.PLACED,
          paymentStatus: PaymentStatus.PENDING,
          etaMinutes,
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: created.id,
          status: OrderStatus.PLACED,
          note: "Order placed; awaiting payment confirmation",
        },
      });

      return created;
    });

    await publishOrderEvent(order.id, "order.status", {
      status: order.status,
      paymentStatus: order.paymentStatus,
      etaMinutes: order.etaMinutes,
      total: order.total,
    });

    return { order, replay: false };
  } catch (err: unknown) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const raced = await prisma.order.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (raced) return verifyReplay(raced);
    }
    throw err;
  }
}

export async function getOrderById(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: { select: { id: true, name: true, lat: true, lng: true } },
      rider: { select: { id: true, lat: true, lng: true, capacity: true, activeLoad: true } },
    },
  });
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  return order;
}

export async function transitionOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  opts: {
    actor: AuthUser;
    delayReason?: string;
    bypassPaymentGate?: boolean;
    onReady?: (orderId: string) => Promise<void>;
  }
) {
  const updated = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: OrderStatus;
        paymentStatus: PaymentStatus;
        customerId: string;
        restaurantId: string;
        riderId: string | null;
      }>
    >`
      SELECT id, status, "paymentStatus", "customerId", "restaurantId", "riderId"
      FROM "Order"
      WHERE id = ${orderId}
      FOR UPDATE
    `;
    const current = rows[0];
    if (!current) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
    }

    assertCanTransitionOrder(opts.actor, current, nextStatus);
    assertValidTransition(current.status, nextStatus);

    if (nextStatus === OrderStatus.ACCEPTED && current.paymentStatus !== PaymentStatus.SUCCEEDED && !opts?.bypassPaymentGate) {
      throw new AppError(409, "PAYMENT_REQUIRED", "Order cannot be accepted before payment succeeds");
    }

    const now = new Date();
    const data: Prisma.OrderUpdateInput = {
      status: nextStatus,
      ...(opts?.delayReason ? { delayReason: opts.delayReason } : {}),
      ...(nextStatus === OrderStatus.ACCEPTED ? { acceptedAt: now } : {}),
      ...(nextStatus === OrderStatus.READY ? { readyAt: now } : {}),
      ...(nextStatus === OrderStatus.PICKED_UP ? { pickedUpAt: now } : {}),
      ...(nextStatus === OrderStatus.DELIVERED ? { deliveredAt: now } : {}),
      ...(nextStatus === OrderStatus.CANCELLED ? { cancelledAt: now } : {}),
    };

    const order = await tx.order.update({
      where: { id: orderId },
      data,
    });

    await tx.orderEvent.create({
      data: {
        orderId,
        status: nextStatus,
        note: opts?.delayReason ?? `Transitioned ${current.status} -> ${nextStatus}`,
      },
    });

    if (nextStatus === OrderStatus.DELIVERED || nextStatus === OrderStatus.CANCELLED) {
      if (order.riderId) {
        await tx.rider.updateMany({
          where: { id: order.riderId, activeLoad: { gt: 0 } },
          data: { activeLoad: { decrement: 1 } },
        });
      }
      await tx.dispatchOffer.updateMany({
        where: { orderId, status: "OFFERED" },
        data: { status: "CANCELLED", respondedAt: now },
      });
    }

    return order;
  });

  await publishOrderEvent(updated.id, "order.status", {
    status: updated.status,
    paymentStatus: updated.paymentStatus,
    etaMinutes: updated.etaMinutes,
    riderId: updated.riderId,
    total: updated.total,
  });

  if (nextStatus === OrderStatus.READY && opts?.onReady) {
    await opts.onReady(updated.id);
  }

  return updated;
}