import "dotenv/config";
import crypto from "crypto";
import { describe, expect, it } from "vitest";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const SECRET = process.env.PAYMENT_WEBHOOK_SECRET ?? "whsec_aiopen_r2_test";

describe("Payment webhook contract", () => {
  it("rejects payment amounts that do not match the order total", async () => {
    const actorsResponse = await fetch(`${BASE_URL}/api/eval/actors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        riders: 0,
        restaurants: 1,
        customers: 1,
        near: { lat: 22.5726, lng: 88.3639 },
        rider_capacity: 2,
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
        "Idempotency-Key": `amount-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        restaurantId: actors.restaurants[0].id,
        total: 100,
        dropoffLat: 22.58,
        dropoffLng: 88.37,
        items: [],
      }),
    });
    expect(orderResponse.status).toBe(201);
    const order = (await orderResponse.json()) as { id: string };
    const eventId = `evt_amount_${crypto.randomUUID()}`;
    const sendPayment = async (amount: number) => {
      const rawBody = JSON.stringify({
        id: eventId,
        type: "payment.succeeded",
        data: { order_id: order.id, amount },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = crypto
        .createHmac("sha256", SECRET)
        .update(`${timestamp}.${rawBody}`)
        .digest("hex");
      return fetch(`${BASE_URL}/api/payments/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Signature": `t=${timestamp},v1=${signature}`,
        },
        body: rawBody,
      });
    };

    const wrongAmount = await sendPayment(1);
    expect(wrongAmount.status).toBe(409);
    expect(await wrongAmount.json()).toMatchObject({
      error: { code: "PAYMENT_AMOUNT_MISMATCH" },
    });

    const correctAmount = await sendPayment(100);
    expect(correctAmount.status).toBe(200);
    expect(await correctAmount.json()).toMatchObject({ status: "processed" });
  });

  it("rejects stale timestamps with a structured 401", async () => {
    const rawBody = JSON.stringify({
      id: `evt_stale_${Date.now()}`,
      type: "payment.succeeded",
      data: { order_id: "00000000-0000-0000-0000-000000000000", amount: 100 },
    });
    const timestamp = Math.floor(Date.now() / 1000) - 600;
    const signature = crypto
      .createHmac("sha256", SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    const response = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": `t=${timestamp},v1=${signature}`,
      },
      body: rawBody,
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      error: { code: "WEBHOOK_TIMESTAMP_EXPIRED", message: expect.any(String) },
    });
  });

  it("rejects forged signatures with the standard error envelope", async () => {
    const rawBody = JSON.stringify({
      id: `evt_forged_${Date.now()}`,
      type: "payment.succeeded",
      data: { order_id: "00000000-0000-0000-0000-000000000000", amount: 100 },
    });
    const timestamp = Math.floor(Date.now() / 1000);

    const response = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": `t=${timestamp},v1=${"0".repeat(64)}`,
      },
      body: rawBody,
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      error: { code: "INVALID_SIGNATURE", message: expect.any(String) },
    });
  });

  it("serves Swagger UI with the documented API paths", async () => {
    const response = await fetch(`${BASE_URL}/docs/`);
    expect(response.status).toBe(200);

    const html = await response.text();
    expect(html).toContain("<title>Swagger UI</title>");
    expect(html).toContain("swagger-ui-init.js");

    const spec = await fetch(`${BASE_URL}/docs/swagger-ui-init.js`);
    expect(spec.status).toBe(200);
    const bootstrap = await spec.text();
    expect(bootstrap).toContain("/api/payments/webhook");
    expect(bootstrap).toContain("/api/orders/{id}/status");
  });
});
