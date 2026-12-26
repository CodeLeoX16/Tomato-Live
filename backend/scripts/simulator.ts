import "dotenv/config";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

const BASE_URL = process.env.SIM_BASE_URL ?? "http://localhost:3000";
const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET ?? "whsec_aiopen_r2_test";
const RIDER_COUNT = Number(process.env.SIM_RIDERS ?? 100);
const ORDER_COUNT = Number(process.env.SIM_ORDERS ?? 300);
const RIDER_CAPACITY = Number(process.env.SIM_CAPACITY ?? 2);
const PING_INTERVAL_MS = 5000;
const RUN_DURATION_MS = Number(process.env.SIM_DURATION_MS ?? 120000);

const prisma = new PrismaClient();

function signWebhook(rawBody: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", WEBHOOK_SECRET).update(`${ts}.${rawBody}`).digest("hex");
  return `t=${ts},v1=${sig}`;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, idx: number) => Promise<void>
) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

async function assertOk(response: Response, operation: string): Promise<void> {
  if (!response.ok) {
    throw new Error(`${operation} failed (${response.status}): ${await response.text()}`);
  }
}

async function main() {
  const center = { lat: 22.5726, lng: 88.3639 };
  const startedAt = Date.now();

  console.log(`Seeding ${RIDER_COUNT} riders, 5 restaurants, ${ORDER_COUNT} customers...`);
  const seedRes = await fetch(`${BASE_URL}/api/eval/actors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      riders: RIDER_COUNT,
      restaurants: 5,
      customers: ORDER_COUNT,
      near: center,
      rider_capacity: RIDER_CAPACITY,
    }),
  });
  if (!seedRes.ok) {
    throw new Error(`Seed failed: ${seedRes.status} ${await seedRes.text()}`);
  }
  const actors = (await seedRes.json()) as {
    riders: Array<{ id: string; token: string; capacity: number }>;
    restaurants: Array<{ id: string; token: string }>;
    customers: Array<{ id: string; token: string }>;
  };
  const workloadStartedAt = Date.now();
  if (
    actors.riders.length !== RIDER_COUNT ||
    actors.restaurants.length !== 5 ||
    actors.customers.length !== ORDER_COUNT
  ) {
    throw new Error("The eval endpoint returned fewer actors than requested");
  }

  // Start 5s rider GPS ping loop
  let pingTick = 0;
  const sendPings = async () => {
    await runWithConcurrency(actors.riders, 25, async (rider, i) => {
      const angle = (i / actors.riders.length) * Math.PI * 2 + pingTick * 0.08;
      const radius = 0.015;
      const lat = center.lat + Math.sin(angle) * radius;
      const lng = center.lng + Math.cos(angle) * radius;
      const response = await fetch(`${BASE_URL}/api/riders/${rider.id}/location`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${rider.token}`,
        },
        body: JSON.stringify({ lat, lng }),
      });
      await assertOk(response, `GPS ping for rider ${rider.id}`);
    });
    pingTick += 1;
  };

  await sendPings();
  let pingLoopError: unknown;
  let inFlightPings: Promise<void> | undefined;
  const pingTimer = setInterval(() => {
    if (inFlightPings) return;
    inFlightPings = sendPings()
      .catch((error: unknown) => {
        pingLoopError = error;
      })
      .finally(() => {
        inFlightPings = undefined;
      });
  }, PING_INTERVAL_MS);

  const orderIds: string[] = [];
  let acceptedCount = 0;
  let orderCreationSeconds = 0;
  let pollingOffers = true;
  let offerLoopError: unknown;

  const pollAndAcceptOffers = async () => {
    while (pollingOffers) {
      await runWithConcurrency(actors.riders, 20, async (rider) => {
        const res = await fetch(`${BASE_URL}/api/riders/${rider.id}/offers`, {
          headers: { Authorization: `Bearer ${rider.token}` },
        });
        await assertOk(res, `Offer lookup for rider ${rider.id}`);
        const data = (await res.json()) as { offers: Array<{ offer_id: string; order_id: string }> };
        for (const offer of data.offers.slice(0, RIDER_CAPACITY)) {
          const acceptRes = await fetch(
            `${BASE_URL}/api/riders/${rider.id}/offers/${offer.offer_id}/accept`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${rider.token}` },
            }
          );
          if (acceptRes.ok) {
            const accepted = (await acceptRes.json()) as {
              offerId: string;
              order: { id: string; riderId: string | null };
            };
            if (accepted.order.id !== offer.order_id || accepted.order.riderId !== rider.id) {
              throw new Error(`Offer ${offer.offer_id} returned an unexpected order assignment`);
            }
            acceptedCount += 1;
          } else if (acceptRes.status !== 409) {
            await assertOk(acceptRes, `Accept offer ${offer.offer_id}`);
          }
        }
      });
      await new Promise((r) => setTimeout(r, 600));
    }
  };
  const offerPolling = pollAndAcceptOffers().catch((error: unknown) => {
    offerLoopError = error;
  });

  try {
    // Create, pay, ACCEPT, and READY orders in bounded batches.
    await runWithConcurrency(
      Array.from({ length: ORDER_COUNT }, (_, i) => i),
      15,
      async (i) => {
        const cust = actors.customers[i % actors.customers.length];
        const rest = actors.restaurants[i % actors.restaurants.length];
        const total = 200 + (i % 5) * 50;

        const createRes = await fetch(`${BASE_URL}/api/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cust.token}`,
            "Idempotency-Key": `sim-${startedAt}-${i}`,
          },
          body: JSON.stringify({
            restaurantId: rest.id,
            total,
            dropoffLat: center.lat + ((i % 10) - 5) * 0.004,
            dropoffLng: center.lng + ((i % 7) - 3) * 0.004,
            items: [{ name: `Item-${i}`, qty: 1, price: total }],
          }),
        });
        await assertOk(createRes, `Create order ${i}`);
        const order = (await createRes.json()) as { id: string };
        orderIds.push(order.id);

        const rawBody = JSON.stringify({
          id: `evt_sim_${startedAt}_${i}`,
          type: "payment.succeeded",
          data: { order_id: order.id, amount: total },
        });

        const paymentRes = await fetch(`${BASE_URL}/api/payments/webhook`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Signature": signWebhook(rawBody) },
          body: rawBody,
        });
        await assertOk(paymentRes, `Payment webhook for order ${order.id}`);

        const acceptedRes = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
          body: JSON.stringify({ status: "ACCEPTED" }),
        });
        await assertOk(acceptedRes, `Accept order ${order.id}`);

        const readyRes = await fetch(`${BASE_URL}/api/orders/${order.id}/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${rest.token}` },
          body: JSON.stringify({ status: "READY" }),
        });
        await assertOk(readyRes, `Mark order ${order.id} ready`);
      }
    );
    orderCreationSeconds = Math.round((Date.now() - workloadStartedAt) / 1000);

    // Polling starts before order creation so the first 30-second offers are not missed.
    const acceptUntil = Date.now() + RUN_DURATION_MS;
    while (Date.now() < acceptUntil) {
      if (pingLoopError) throw pingLoopError;
      if (offerLoopError) throw offerLoopError;
      await new Promise((r) => setTimeout(r, 600));
    }
  } finally {
    pollingOffers = false;
    clearInterval(pingTimer);
    await offerPolling;
    if (inFlightPings) await inFlightPings;
  }
  if (pingLoopError) throw pingLoopError;
  if (offerLoopError) throw offerLoopError;

  // Audit DB invariants
  const dbOrders = await prisma.order.findMany({
    where: { id: { in: orderIds } },
    select: { id: true, riderId: true, status: true },
  });
  const acceptedOffers = await prisma.dispatchOffer.groupBy({
    by: ["orderId"],
    where: { orderId: { in: orderIds }, status: "ACCEPTED" },
    _count: { orderId: true },
  });
  const acceptedOffersTotal = acceptedOffers.reduce((total, group) => total + group._count.orderId, 0);
  const doubleAssignedOrders = acceptedOffers.filter((g) => g._count.orderId > 1);

  const simulatorRiderIds = new Set(actors.riders.map((rider) => rider.id));
  const assignedRiderIds = Array.from(
    new Set(dbOrders.flatMap((order) => (order.riderId ? [order.riderId] : [])))
  );
  const dbRiders = await prisma.rider.findMany({
    where: { id: { in: assignedRiderIds } },
    select: { id: true, activeLoad: true, capacity: true },
  });
  const capacityViolations = dbRiders.filter((r) => r.activeLoad > r.capacity);
  const externalAssignedOrders = dbOrders.filter(
    (order) => order.riderId !== null && !simulatorRiderIds.has(order.riderId)
  );

  console.table({
    ordersCreated: orderIds.length,
    assignedOrders: dbOrders.filter((o) => o.riderId !== null).length,
    successfulAcceptRequests: acceptedCount,
    acceptedOffersTotal,
    externalAssignedOrders: externalAssignedOrders.length,
    doubleAssignedOrders: doubleAssignedOrders.length,
    capacityViolations: capacityViolations.length,
    gpsPingTicks: pingTick,
    orderCreationSec: orderCreationSeconds,
    elapsedSec: Math.round((Date.now() - startedAt) / 1000),
  });

  if (
    orderIds.length !== ORDER_COUNT ||
    acceptedCount === 0 ||
    acceptedOffersTotal === 0 ||
    dbOrders.filter((o) => o.riderId !== null).length !== acceptedOffersTotal ||
    doubleAssignedOrders.length > 0 ||
    capacityViolations.length > 0
  ) {
    process.exitCode = 1;
  }

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});