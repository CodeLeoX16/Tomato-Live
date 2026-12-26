import { Queue } from "bullmq";
import { bullConnection } from "../../config/redis";
import { env } from "../../config/env";

export const DISPATCH_QUEUE_NAME = "tomato-dispatch";
export const OFFER_EXPIRY_QUEUE_NAME = "tomato-offer-expiry";

export const dispatchQueue = new Queue(DISPATCH_QUEUE_NAME, {
  connection: bullConnection,
  prefix: env.BULLMQ_PREFIX,
  defaultJobOptions: {
    removeOnComplete: { age: 3600, count: 5000 },
    removeOnFail: { age: 86400, count: 10000 },
  },
});

export const offerExpiryQueue = new Queue(OFFER_EXPIRY_QUEUE_NAME, {
  connection: bullConnection,
  prefix: env.BULLMQ_PREFIX,
  defaultJobOptions: {
    removeOnComplete: { age: 3600, count: 5000 },
    removeOnFail: { age: 86400, count: 10000 },
  },
});

export async function enqueueDispatch(orderId: string, attempt = 1, delayMs = 0) {
  await dispatchQueue.add(
    "dispatch-order",
    { orderId, attempt },
    {
      jobId: `dispatch-${orderId}-attempt-${attempt}`,
      delay: delayMs,
      attempts: 3,
      backoff: { type: "exponential", delay: 500 },
    }
  );
}

export async function scheduleOfferExpiry(
  offerId: string,
  orderId: string,
  riderId: string,
  attempt: number
) {
  await offerExpiryQueue.add(
    "expire-offer",
    { offerId, orderId, riderId, attempt },
    {
      jobId: `expire-${offerId}`,
      delay: env.OFFER_TIMEOUT_SECONDS * 1000,
    }
  );
}