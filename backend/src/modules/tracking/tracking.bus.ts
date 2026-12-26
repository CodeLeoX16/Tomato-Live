import Redis from "ioredis";
import { env } from "../../config/env";
import { redis } from "../../config/redis";

export function orderTrackingChannel(orderId: string): string {
  return `order:track:${orderId}`;
}

export async function publishOrderEvent(
  orderId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  await redis.publish(
    orderTrackingChannel(orderId),
    JSON.stringify({ event, orderId, timestamp: new Date().toISOString(), ...payload })
  );
}

export function createOrderSubscriber(): Redis {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
}