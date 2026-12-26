import { Router } from "express";
import express from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { AppError } from "../../common/errors";
import { verifyWebhookSignature } from "./webhook.verify";
import { processPaymentWebhook } from "./payment.service";

export const paymentRouter = Router();

const webhookSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z.object({
    order_id: z.string().uuid(),
    amount: z.number().nonnegative(),
  }),
});

paymentRouter.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res, next) => {
    try {
      const rawBody = req.body as Buffer;
      if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
        throw new AppError(400, "EMPTY_BODY", "Raw JSON body required for signature check");
      }

      verifyWebhookSignature(req.header("X-Signature"), rawBody, env.PAYMENT_WEBHOOK_SECRET);

      const parsedJson = JSON.parse(rawBody.toString("utf8"));
      const payload = webhookSchema.parse(parsedJson);

      const result = await processPaymentWebhook(payload);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);