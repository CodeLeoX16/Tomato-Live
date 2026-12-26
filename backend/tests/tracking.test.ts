import "dotenv/config";
import crypto from "crypto";
import { describe, expect, it } from "vitest";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const SECRET = process.env.PAYMENT_WEBHOOK_SECRET ?? "whsec_aiopen_r2_test";

describe("Order tracking SSE", () => {
  it("sends an initial snapshot before subsequent order events", async () => {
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
      customers: Array<{ id: string; token: string }>;
    };
    const orderResponse = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${actors.customers[0].token}`,
        "Idempotency-Key": `tracking-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        restaurantId: actors.restaurants[0].id,
        total: 75,
        dropoffLat: 22.58,
        dropoffLng: 88.37,
        items: [],
      }),
    });
    expect(orderResponse.status).toBe(201);
    const order = (await orderResponse.json()) as { id: string };

    const controller = new AbortController();
    const streamResponse = await fetch(`${BASE_URL}/api/orders/${order.id}/track`, {
      headers: { Authorization: `Bearer ${actors.customers[0].token}` },
      signal: controller.signal,
    });
    expect(streamResponse.status).toBe(200);
    expect(streamResponse.headers.get("content-type")).toContain("text/event-stream");
    const reader = streamResponse.body!.getReader();
    const decoder = new TextDecoder();

    try {
      const initial = await reader.read();
      const initialText = decoder.decode(initial.value);
      expect(initialText).toContain("event: snapshot");
      expect(initialText).toContain(order.id);

      const rawBody = JSON.stringify({
        id: `evt_track_${crypto.randomUUID()}`,
        type: "payment.succeeded",
        data: { order_id: order.id, amount: 75 },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = crypto
        .createHmac("sha256", SECRET)
        .update(`${timestamp}.${rawBody}`)
        .digest("hex");
      const paymentResponse = await fetch(`${BASE_URL}/api/payments/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Signature": `t=${timestamp},v1=${signature}`,
        },
        body: rawBody,
      });
      expect(paymentResponse.status).toBe(200);

      const update = await reader.read();
      expect(decoder.decode(update.value)).toContain("event: payment.succeeded");
    } finally {
      await reader.cancel();
      controller.abort();
    }
  });
});
