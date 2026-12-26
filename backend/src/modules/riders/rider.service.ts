// src/modules/riders/rider.service.ts
import { OfferStatus, OrderStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../common/errors";
import { publishOrderEvent } from "../tracking/tracking.bus";

export async function getActiveRiderOffers(riderId: string) {
  const now = new Date();
  const offers = await prisma.dispatchOffer.findMany({
    where: {
      riderId,
      status: OfferStatus.OFFERED,
      expiresAt: { gt: now },
      order: { status: OrderStatus.READY, riderId: null },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      orderId: true,
      expiresAt: true,
      isBatched: true,
    },
  });

  return offers.map((o) => ({
    offer_id: o.id,
    order_id: o.orderId,
    expires_at: o.expiresAt,
    is_batched: o.isBatched,
  }));
}

export async function acceptOfferAtomic(riderId: string, offerId: string) {
  const result = await prisma.$transaction(async (tx) => {
    // Lock offer row
    const offerRows = await tx.$queryRaw<
      Array<{ id: string; orderId: string; riderId: string; status: OfferStatus; expiresAt: Date }>
    >`
      SELECT id, "orderId", "riderId", status, "expiresAt"
      FROM "DispatchOffer"
      WHERE id = ${offerId}
      FOR UPDATE
    `;
    const offer = offerRows[0];
    if (!offer || offer.riderId !== riderId) {
      return { error: new AppError(404, "OFFER_NOT_FOUND", "Offer not found for this rider") };
    }

    const now = new Date();
    if (offer.status !== OfferStatus.OFFERED || offer.expiresAt <= now) {
      if (offer.status === OfferStatus.OFFERED) {
        await tx.dispatchOffer.update({
          where: { id: offerId },
          data: { status: OfferStatus.EXPIRED, respondedAt: now },
        });
      }
      return { error: new AppError(409, "OFFER_EXPIRED", "Offer has expired or is no longer available") };
    }

    // Lock order row (prevents double assignment)
    const orderRows = await tx.$queryRaw<
      Array<{ id: string; status: OrderStatus; riderId: string | null }>
    >`
      SELECT id, status, "riderId"
      FROM "Order"
      WHERE id = ${offer.orderId}
      FOR UPDATE
    `;
    const order = orderRows[0];
    if (!order || order.status !== OrderStatus.READY || order.riderId !== null) {
      return { error: new AppError(409, "ORDER_ALREADY_ASSIGNED", "Order is no longer available for assignment") };
    }

    // Lock rider row (enforces capacity)
    const riderRows = await tx.$queryRaw<
      Array<{ id: string; capacity: number; activeLoad: number }>
    >`
      SELECT id, capacity, "activeLoad"
      FROM "Rider"
      WHERE id = ${riderId}
      FOR UPDATE
    `;
    const rider = riderRows[0];
    if (!rider || rider.activeLoad >= rider.capacity) {
      return { error: new AppError(409, "RIDER_AT_CAPACITY", "Rider has reached maximum delivery capacity") };
    }

    await tx.dispatchOffer.update({
      where: { id: offerId },
      data: { status: OfferStatus.ACCEPTED, respondedAt: now },
    });

    // Cancel all competing offers for this order
    await tx.dispatchOffer.updateMany({
      where: {
        orderId: offer.orderId,
        id: { not: offerId },
        status: OfferStatus.OFFERED,
      },
      data: { status: OfferStatus.CANCELLED, respondedAt: now },
    });

    await tx.rider.update({
      where: { id: riderId },
      data: { activeLoad: { increment: 1 } },
    });

    const updatedOrder = await tx.order.update({
      where: { id: offer.orderId },
      data: { riderId },
    });

    return { value: { offerId, order: updatedOrder } };
  });

  if ("error" in result) throw result.error;
  const accepted = result.value;

  await publishOrderEvent(accepted.order.id, "rider.assigned", {
    riderId,
    offerId: accepted.offerId,
    status: accepted.order.status,
  });

  return accepted;
}