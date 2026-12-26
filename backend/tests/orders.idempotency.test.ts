import "dotenv/config";
import crypto from "crypto";
import { describe, expect, it } from "vitest";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";

describe("Order idempotency", () => {
  it("replays the same request and rejects key reuse for a different payload", async () => {
    const actorsResponse = await fetch(`${BASE_URL}/api/eval/actors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        riders: 0,
        restaurants: 1,
        customers: 1,
        near: { lat: 22.5726, lng: 88.3639 },
      }),
    });
    expect(actorsResponse.status).toBe(201);
    const actors = (await actorsResponse.json()) as {
      restaurants: Array<{ id: string }>;
      customers: Array<{ token: string }>;
    };
    const key = `idempotency-${crypto.randomUUID()}`;
    const createOrder = (total: number) =>
      fetch(`${BASE_URL}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${actors.customers[0].token}`,
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          restaurantId: actors.restaurants[0].id,
          total,
          dropoffLat: 22.58,
          dropoffLng: 88.37,
          items: [{ price: 100, qty: 1, name: "Meal" }],
        }),
      });

    const first = await createOrder(100);
    expect(first.status).toBe(201);
    const original = (await first.json()) as { id: string };

    const replay = await createOrder(100);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ id: original.id });

    const changedPayload = await createOrder(200);
    expect(changedPayload.status).toBe(409);
    expect(await changedPayload.json()).toMatchObject({
      error: { code: "IDEMPOTENCY_KEY_REUSED" },
    });
  });
});
