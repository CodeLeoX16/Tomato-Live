import "dotenv/config";
import crypto from "crypto";
import { describe, expect, it } from "vitest";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";

describe("Authentication and resource ownership", () => {
  it("registers and logs in customers without returning password data", async () => {
    const email = `auth-${crypto.randomUUID()}@eval.tomato.local`;
    const registration = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "CUSTOMER",
        name: "Auth Test",
        email,
        password: "correct-horse-battery",
      }),
    });
    expect(registration.status).toBe(201);
    const registrationBody = (await registration.json()) as {
      user: { email: string; role: string; passwordHash?: string };
      token: string;
    };
    expect(registrationBody.user).toMatchObject({ email, role: "CUSTOMER" });
    expect(registrationBody.user.passwordHash).toBeUndefined();
    expect(registrationBody.token).toEqual(expect.any(String));

    const login = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "correct-horse-battery" }),
    });
    expect(login.status).toBe(200);
    expect(await login.json()).toMatchObject({ user: { email, role: "CUSTOMER" }, token: expect.any(String) });

    const invalidLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "wrong-password" }),
    });
    expect(invalidLogin.status).toBe(401);
    expect(await invalidLogin.json()).toMatchObject({ error: { code: "INVALID_CREDENTIALS" } });
  });

  it("does not allow a customer to read another customer's order", async () => {
    const seed = await fetch(`${BASE_URL}/api/eval/actors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        riders: 0,
        restaurants: 1,
        customers: 2,
        near: { lat: 35, lng: -120 },
      }),
    });
    expect(seed.status).toBe(201);
    const actors = (await seed.json()) as {
      restaurants: Array<{ id: string }>;
      customers: Array<{ id: string; token: string }>;
    };
    const created = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${actors.customers[0].token}`,
        "Idempotency-Key": `owner-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        restaurantId: actors.restaurants[0].id,
        total: 100,
        dropoffLat: 35.01,
        dropoffLng: -120.01,
        items: [],
      }),
    });
    expect(created.status).toBe(201);
    const order = (await created.json()) as { id: string };
    const response = await fetch(`${BASE_URL}/api/orders/${order.id}`, {
      headers: { Authorization: `Bearer ${actors.customers[1].token}` },
    });
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "ORDER_NOT_FOUND" } });
  });
});
