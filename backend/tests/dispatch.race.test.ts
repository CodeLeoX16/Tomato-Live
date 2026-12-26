import "dotenv/config";
import crypto from "crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { redis } from "../src/config/redis";
import { findCandidateRiders } from "../src/modules/riders/location.service";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET ?? "whsec_aiopen_r2_test";

const prisma = new PrismaClient();

function signWebhook(rawBody: string, timestampSec = Math.floor(Date.now() / 1000)): string {
  const sig = crypto
    .createHmac("sha256", WEBHOOK_SECRET)
    .update(`${timestampSec}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSec},v1=${sig}`;
}

async function seedActors(params: {
  riders: number;
  restaurants: number;
  customers: number;
  rider_capacity: number;
  near?: { lat: number; lng: number };
}) {
  const res = await fetch(`${BASE_URL}/api/eval/actors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...params,
      near: params.near ?? { lat: 22.5726, lng: 88.3639 },
    }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as {
    riders: Array<{ id: string; token: string; capacity: number }>;
    restaurants: Array<{ id: string; token: string }>;
    customers: Array<{ id: string; token: string }>;
  };
}

async function createAndPayOrder(params: {
  customerToken: string;
  restaurantToken: string;
  restaurantId: string;
  total: number;
  idemKey: string;
}) {
  const createRes = await fetch(`${BASE_URL}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.customerToken}`,
      "Idempotency-Key": params.idemKey,
    },
    body: JSON.stringify({
      restaurantId: params.restaurantId,
      total: params.total,
      dropoffLat: 22.582,
      dropoffLng: 88.378,
      items: [{ name: "Test Meal", qty: 1, price: params.total }],
    }),
  });
  expect([200, 201]).toContain(createRes.status);
  const order = (await createRes.json()) as { id: string; status: string; total: number };

  const prematureAccept = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.restaurantToken}`,
    },
    body: JSON.stringify({ status: "ACCEPTED" }),
  });
  expect(prematureAccept.status).toBe(409);
  expect(await prematureAccept.json()).toMatchObject({ error: { code: "PAYMENT_REQUIRED" } });

  const rawBody = JSON.stringify({
    id: `evt_${crypto.randomUUID().replace(/-/g, "")}`,
    type: "payment.succeeded",
    data: { order_id: order.id, amount: params.total },
  });

  const payRes = await fetch(`${BASE_URL}/api/payments/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Signature": signWebhook(rawBody),
    },
    body: rawBody,
  });
  expect(payRes.status).toBe(200);
  expect(await payRes.json()).toMatchObject({ status: "processed" });

  return order;
}

async function waitForOffer(
  riderId: string,
  riderToken: string,
  orderId: string,
  timeoutMs = 15000
): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${BASE_URL}/api/riders/${riderId}/offers`, {
      headers: { Authorization: `Bearer ${riderToken}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { offers: Array<{ offer_id: string; order_id: string }> };
    const match = body.offers.find((o) => o.order_id === orderId);
    if (match) return match.offer_id;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for offer on order ${orderId}`);
}

describe("Tomato Live G1: Concurrency, Capacity & Webhook Replay", () => {
  beforeAll(async () => {
    const health = await fetch(`${BASE_URL}/health`);
    expect(health.ok).toBe(true);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });

  it("finds online riders behind stale nearby GEO entries", async () => {
    const prefix = `location-test-${crypto.randomUUID()}`;
    const staleRiderIds = Array.from({ length: 25 }, (_, i) => `${prefix}-stale-${i}`);
    const activeRiderId = `${prefix}-active`;
    const pipeline = redis.pipeline();

    for (const riderId of staleRiderIds) {
      pipeline.geoadd("riders:geo", -73, 40, riderId);
    }
    pipeline.geoadd("riders:geo", -73, 40.01, activeRiderId);
    pipeline.setex(`rider:online:${activeRiderId}`, 60, "1");

    try {
      await pipeline.exec();
      const candidates = await findCandidateRiders(40, -73, 5, 1);
      expect(candidates).toEqual([
        expect.objectContaining({ riderId: activeRiderId }),
      ]);
    } finally {
      await redis.del(`rider:online:${activeRiderId}`);
      await redis.zrem("riders:geo", ...staleRiderIds, activeRiderId);
    }
  });

  it("allows only 1 winner under 10 parallel offer accepts", async () => {
    const near = { lat: 35, lng: -120 };
    const actors = await seedActors({
      riders: 1,
      restaurants: 1,
      customers: 1,
      rider_capacity: 2,
      near,
    });
    const rider = actors.riders[0];
    const rest = actors.restaurants[0];
    const cust = actors.customers[0];

    const locationRes = await fetch(`${BASE_URL}/api/riders/${rider.id}/location`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rider.token}` },
      body: JSON.stringify(near),
    });
    expect(locationRes.status).toBe(200);

    const order = await createAndPayOrder({
      customerToken: cust.token,
      restaurantToken: rest.token,
      restaurantId: rest.id,
      total: 299,
      idemKey: `race-${crypto.randomUUID()}`,
    });

    const acceptedRes = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
      body: JSON.stringify({ status: "ACCEPTED" }),
    });
    expect(acceptedRes.status).toBe(200);
    const readyRes = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
      body: JSON.stringify({ status: "READY" }),
    });
    expect(readyRes.status).toBe(200);

    const offerId = await waitForOffer(rider.id, rider.token, order.id);

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        fetch(`${BASE_URL}/api/riders/${rider.id}/offers/${offerId}/accept`, {
          method: "POST",
          headers: { Authorization: `Bearer ${rider.token}` },
        })
      )
    );

    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(9);
    const winner = results.find((response) => response.status === 200)!;
    expect(await winner.json()).toMatchObject({
      order: { id: order.id, riderId: rider.id },
    });

    const dbOrder = await prisma.order.findUnique({ where: { id: order.id } });
    expect(dbOrder?.riderId).toBe(rider.id);

    const restaurantPickup = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rest.token}`,
      },
      body: JSON.stringify({ status: "PICKED_UP" }),
    });
    expect(restaurantPickup.status).toBe(403);
    expect(await restaurantPickup.json()).toMatchObject({ error: { code: "FORBIDDEN" } });

    const riderPickup = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rider.token}`,
      },
      body: JSON.stringify({ status: "PICKED_UP" }),
    });
    expect(riderPickup.status).toBe(200);

    const riderDelivery = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rider.token}`,
      },
      body: JSON.stringify({ status: "DELIVERED" }),
    });
    expect(riderDelivery.status).toBe(200);

    const dbRider = await prisma.rider.findUnique({ where: { id: rider.id } });
    expect(dbRider?.activeLoad).toBe(0);
  });

  it("enforces rider_capacity=1 across two concurrent orders", async () => {
    const near = { lat: 40, lng: -100 };
    const actors = await seedActors({
      riders: 1,
      restaurants: 1,
      customers: 2,
      rider_capacity: 1,
      near,
    });
    const rider = actors.riders[0];
    const rest = actors.restaurants[0];

    const locationRes = await fetch(`${BASE_URL}/api/riders/${rider.id}/location`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rider.token}` },
      body: JSON.stringify(near),
    });
    expect(locationRes.status).toBe(200);

    const orders = await Promise.all([
      createAndPayOrder({
        customerToken: actors.customers[0].token,
        restaurantToken: rest.token,
        restaurantId: rest.id,
        total: 180,
        idemKey: `cap-1-${crypto.randomUUID()}`,
      }),
      createAndPayOrder({
        customerToken: actors.customers[1].token,
        restaurantToken: rest.token,
        restaurantId: rest.id,
        total: 220,
        idemKey: `cap-2-${crypto.randomUUID()}`,
      }),
    ]);

    for (const ord of orders) {
      const acceptedRes = await fetch(`${BASE_URL}/api/orders/${ord.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
        body: JSON.stringify({ status: "ACCEPTED" }),
      });
      expect(acceptedRes.status).toBe(200);
      const readyRes = await fetch(`${BASE_URL}/api/orders/${ord.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
        body: JSON.stringify({ status: "READY" }),
      });
      expect(readyRes.status).toBe(200);
    }

    const offer1 = await waitForOffer(rider.id, rider.token, orders[0].id);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const liveOffers = await prisma.dispatchOffer.count({
      where: {
        riderId: rider.id,
        status: "OFFERED",
        expiresAt: { gt: new Date() },
      },
    });
    expect(liveOffers).toBeLessThanOrEqual(rider.capacity);

    const accept1 = await fetch(`${BASE_URL}/api/riders/${rider.id}/offers/${offer1}/accept`, {
      method: "POST",
      headers: { Authorization: `Bearer ${rider.token}` },
    });
    expect(accept1.status).toBe(200);

    const availableOffer = await prisma.dispatchOffer.findFirst({
      where: {
        orderId: orders[1].id,
        riderId: rider.id,
        status: "OFFERED",
        expiresAt: { gt: new Date() },
      },
    });
    const offer2 = availableOffer ?? await prisma.dispatchOffer.create({
      data: {
        orderId: orders[1].id,
        riderId: rider.id,
        status: "OFFERED",
        expiresAt: new Date(Date.now() + 30000),
      },
    });
    const accept2 = await fetch(`${BASE_URL}/api/riders/${rider.id}/offers/${offer2.id}/accept`, {
      method: "POST",
      headers: { Authorization: `Bearer ${rider.token}` },
    });
    expect(accept2.status).toBe(409);
    expect(await accept2.json()).toMatchObject({ error: { code: "RIDER_AT_CAPACITY" } });

    const dbRider = await prisma.rider.findUnique({ where: { id: rider.id } });
    expect(dbRider?.activeLoad).toBeLessThanOrEqual(1);
  });

  it("rejects expired offers with 409 OFFER_EXPIRED", async () => {
    const near = { lat: 45, lng: -80 };
    const actors = await seedActors({
      riders: 1,
      restaurants: 1,
      customers: 1,
      rider_capacity: 2,
      near,
    });
    const rider = actors.riders[0];
    const rest = actors.restaurants[0];
    const cust = actors.customers[0];

    const locationRes = await fetch(`${BASE_URL}/api/riders/${rider.id}/location`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rider.token}` },
      body: JSON.stringify(near),
    });
    expect(locationRes.status).toBe(200);

    const order = await createAndPayOrder({
      customerToken: cust.token,
      restaurantToken: rest.token,
      restaurantId: rest.id,
      total: 150,
      idemKey: `exp-${crypto.randomUUID()}`,
    });

    const acceptedRes = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
      body: JSON.stringify({ status: "ACCEPTED" }),
    });
    expect(acceptedRes.status).toBe(200);
    const readyRes = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
      body: JSON.stringify({ status: "READY" }),
    });
    expect(readyRes.status).toBe(200);

    const offerId = await waitForOffer(rider.id, rider.token, order.id);

    await prisma.dispatchOffer.update({
      where: { id: offerId },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });

    const res = await fetch(`${BASE_URL}/api/riders/${rider.id}/offers/${offerId}/accept`, {
      method: "POST",
      headers: { Authorization: `Bearer ${rider.token}` },
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("OFFER_EXPIRED");
  });

  it("rejects forged webhooks and deduplicates exact replays", async () => {
    const actors = await seedActors({ riders: 0, restaurants: 1, customers: 1, rider_capacity: 2 });
    const createRes = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${actors.customers[0].token}`,
        "Idempotency-Key": `pay-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        restaurantId: actors.restaurants[0].id,
        total: 500,
        dropoffLat: 22.58,
        dropoffLng: 88.37,
        items: [],
      }),
    });
    expect(createRes.status).toBe(201);
    const order = (await createRes.json()) as { id: string };

    const rawBody = JSON.stringify({
      id: `evt_${crypto.randomUUID().replace(/-/g, "")}`,
      type: "payment.succeeded",
      data: { order_id: order.id, amount: 500 },
    });

    const forged = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`,
      },
      body: rawBody,
    });
    expect(forged.status).toBe(401);
    expect(await forged.json()).toMatchObject({
      error: { code: "INVALID_SIGNATURE", message: expect.any(String) },
    });

    const sig = signWebhook(rawBody);
    const first = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Signature": sig },
      body: rawBody,
    });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ status: "processed" });

    const replay = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Signature": sig },
      body: rawBody,
    });
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ status: "duplicate_ignored" });
  });
});