import { OfferStatus, OrderStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { AppError } from "../../common/errors";
import { assertCanReadOrder } from "../orders/order.authorization";
import type { AuthUser } from "../../common/middleware/auth";

export type DelayCategory =
  | "NONE_ON_TRACK"
  | "PAYMENT_PENDING"
  | "KITCHEN_PREP_DELAY"
  | "NO_RIDER_IN_RADIUS"
  | "OFFER_CASCADE_TIMEOUT"
  | "RIDER_OFFLINE_STALE"
  | "TRAFFIC_OR_ROUTE_DETOUR";

export interface OrderDiagnostics {
  orderId: string;
  status: OrderStatus;
  paymentStatus: string;
  total: number;
  etaMinutes: number | null;
  riderId: string | null;
  riderLocation: { lat: number; lng: number } | null;
  riderOnline: boolean;
  secondsSinceLastPing: number | null;
  activeOfferCount: number;
  expiredOfferCount: number;
  delayCategory: DelayCategory;
  delayReason: string | null;
}

export async function getOrderDiagnostics(orderId: string, user: AuthUser): Promise<OrderDiagnostics> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      rider: true,
      offers: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });

  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  assertCanReadOrder(user, order);

  const now = Date.now();
  const riderOnline = order.riderId
    ? (await redis.exists(`rider:online:${order.riderId}`)) === 1
    : false;

  const secondsSinceLastPing = order.rider?.lastPingAt
    ? Math.max(0, Math.floor((now - order.rider.lastPingAt.getTime()) / 1000))
    : null;

  const activeOfferCount = order.offers.filter(
    (o) => o.status === OfferStatus.OFFERED && o.expiresAt.getTime() > now
  ).length;
  const expiredOfferCount = order.offers.filter((o) => o.status === OfferStatus.EXPIRED).length;

  let delayCategory: DelayCategory = "NONE_ON_TRACK";

  if (order.status === OrderStatus.DELIVERED || order.status === OrderStatus.CANCELLED) {
    delayCategory = "NONE_ON_TRACK";
  } else if (order.paymentStatus !== "SUCCEEDED" && order.status === OrderStatus.PLACED) {
    delayCategory = "PAYMENT_PENDING";
  } else if (order.status === OrderStatus.PLACED || order.status === OrderStatus.ACCEPTED) {
    delayCategory = "KITCHEN_PREP_DELAY";
  } else if (order.status === OrderStatus.READY && !order.riderId) {
    delayCategory = expiredOfferCount > 0 ? "OFFER_CASCADE_TIMEOUT" : "NO_RIDER_IN_RADIUS";
  } else if (order.riderId && (!riderOnline || (secondsSinceLastPing ?? 0) > env.RIDER_OFFLINE_SECONDS)) {
    delayCategory = "RIDER_OFFLINE_STALE";
  } else if ((order.etaMinutes ?? 0) >= 25 || Boolean(order.delayReason)) {
    delayCategory = "TRAFFIC_OR_ROUTE_DETOUR";
  }

  return {
    orderId: order.id,
    status: order.status,
    paymentStatus: order.paymentStatus,
    total: order.total,
    etaMinutes: order.etaMinutes,
    riderId: order.riderId,
    riderLocation: order.rider ? { lat: order.rider.lat, lng: order.rider.lng } : null,
    riderOnline,
    secondsSinceLastPing,
    activeOfferCount,
    expiredOfferCount,
    delayCategory,
    delayReason: order.delayReason,
  };
}