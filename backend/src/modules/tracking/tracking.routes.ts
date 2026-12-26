import { Router } from "express";
import { prisma } from "../../config/prisma";
import { AppError } from "../../common/errors";
import { requireAuth } from "../../common/middleware/auth";
import { assertCanReadOrder } from "../orders/order.authorization";
import { createOrderSubscriber, orderTrackingChannel } from "./tracking.bus";

export const trackingRouter = Router();

trackingRouter.get("/:id/track", requireAuth, async (req, res, next) => {
  const channel = orderTrackingChannel(req.params.id);
  const sub = createOrderSubscriber();
  let snapshotSent = false;
  let cleanedUp = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const bufferedMessages: string[] = [];

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (heartbeat) clearInterval(heartbeat);
    await sub.unsubscribe(channel).catch(() => undefined);
    sub.disconnect();
  };

  res.once("close", () => {
    void cleanup();
  });

  const sendMessage = (message: string) => {
    try {
      const parsed = JSON.parse(message) as { event?: string };
      sendEvent(parsed.event ?? "update", parsed);
    } catch {
      sendEvent("update", { raw: message });
    }
  };

  const sendEvent = (event: string, payload: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  sub.on("message", (_channel, message) => {
    if (!snapshotSent) {
      bufferedMessages.push(message);
      return;
    }
    sendMessage(message);
  });

  try {
    await sub.subscribe(channel);
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        restaurant: { select: { lat: true, lng: true, name: true } },
        rider: { select: { id: true, lat: true, lng: true, lastPingAt: true } },
      },
    });

    if (!order) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
    }
    assertCanReadOrder(req.user!, order);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    sendEvent("snapshot", {
      orderId: order.id,
      status: order.status,
      paymentStatus: order.paymentStatus,
      total: order.total,
      riderId: order.riderId,
      etaMinutes: order.etaMinutes,
      delayReason: order.delayReason,
      riderLocation: order.rider ? { lat: order.rider.lat, lng: order.rider.lng } : null,
      dropoff: { lat: order.dropoffLat, lng: order.dropoffLng },
    });
    snapshotSent = true;
    for (const message of bufferedMessages.splice(0)) sendMessage(message);

    heartbeat = setInterval(() => {
      res.write(": keepalive\n\n");
    }, 15000);
  } catch (err) {
    await cleanup();
    return next(err);
  }
});