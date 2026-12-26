import { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../common/errors";
import { publishOrderEvent } from "../tracking/tracking.bus";

export interface PaymentWebhookPayload {
  id: string;
  type: string;
  data: {
    order_id: string;
    amount: number;
  };
}

export async function processPaymentWebhook(payload: PaymentWebhookPayload) {
  if (payload.type !== "payment.succeeded") {
    return { status: "ignored", eventId: payload.id };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const replay = await tx.processedWebhook.findUnique({ where: { id: payload.id } });
      if (replay) {
        return { duplicate: true as const, orderId: replay.orderId ?? undefined };
      }

      const orderRows = await tx.$queryRaw<
        Array<{ id: string; status: OrderStatus; paymentStatus: PaymentStatus; total: number }>
      >`
        SELECT id, status, "paymentStatus", total
        FROM "Order"
        WHERE id = ${payload.data.order_id}
        FOR UPDATE
      `;
      const order = orderRows[0];

      if (!order) {
        throw new AppError(404, "ORDER_NOT_FOUND", "Order referenced by payment webhook not found");
      }
      const concurrentReplay = await tx.processedWebhook.findUnique({ where: { id: payload.id } });
      if (concurrentReplay) {
        return { duplicate: true as const, orderId: concurrentReplay.orderId ?? undefined };
      }
      if (Math.abs(order.total - payload.data.amount) > 0.01) {
        throw new AppError(409, "PAYMENT_AMOUNT_MISMATCH", "Payment amount does not match the order total");
      }
      if (order.status !== OrderStatus.PLACED && order.paymentStatus !== PaymentStatus.SUCCEEDED) {
        throw new AppError(409, "ORDER_NOT_PAYABLE", "Order is no longer payable");
      }

      await tx.processedWebhook.create({
        data: {
          id: payload.id,
          type: payload.type,
          orderId: payload.data.order_id,
        },
      });

      const updated = await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: PaymentStatus.SUCCEEDED },
      });

      return { duplicate: false as const, order: updated };
    });

    if (result.duplicate) {
      return { status: "duplicate_ignored", eventId: payload.id, orderId: result.orderId };
    }

    await publishOrderEvent(result.order.id, "payment.succeeded", {
      paymentStatus: result.order.paymentStatus,
      status: result.order.status,
      amount: payload.data.amount,
    });

    return { status: "processed", eventId: payload.id, orderId: result.order.id };
  } catch (err: unknown) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { status: "duplicate_ignored", eventId: payload.id };
    }
    throw err;
  }
}