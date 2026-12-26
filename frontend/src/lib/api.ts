import type {
  EvalActors,
  OrderDTO,
  OrderStatus,
  RiderOfferDTO,
  SupportResponse,
} from "../types/tomato";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") || "http://localhost:3000";

const WEBHOOK_SECRET =
  import.meta.env.VITE_WEBHOOK_SECRET || "whsec_aiopen_r2_test";

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg =
      data?.error?.message || data?.message || `HTTP ${res.status} ${res.statusText}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function signWebhookBody(rawBody: string): Promise<string> {
  const ts = Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}.${rawBody}`));
  const hex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${ts},v1=${hex}`;
}

export const api = {
  health: async () => {
    const res = await fetch(`${API_BASE_URL}/health`);
    return parseJson<{ status: string; service: string }>(res);
  },

  seedActors: async () => {
    const res = await fetch(`${API_BASE_URL}/api/eval/actors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        riders: 1,
        restaurants: 1,
        customers: 1,
        rider_capacity: 2,
        near: { lat: 22.5726, lng: 88.3639 },
      }),
    });
    return parseJson<EvalActors>(res);
  },

  createOrder: async (params: {
    customerToken: string;
    restaurantId: string;
    total: number;
    dropoffLat: number;
    dropoffLng: number;
    itemName: string;
  }) => {
    const idemKey = `ui-${crypto.randomUUID()}`;
    const res = await fetch(`${API_BASE_URL}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.customerToken}`,
        "Idempotency-Key": idemKey,
      },
      body: JSON.stringify({
        restaurantId: params.restaurantId,
        total: params.total,
        dropoffLat: params.dropoffLat,
        dropoffLng: params.dropoffLng,
        items: [{ name: params.itemName, qty: 1, price: params.total }],
      }),
    });
    return parseJson<OrderDTO>(res);
  },

  sendPaymentWebhook: async (orderId: string, amount: number) => {
    const rawBody = JSON.stringify({
      id: `evt_ui_${crypto.randomUUID().replace(/-/g, "")}`,
      type: "payment.succeeded",
      data: { order_id: orderId, amount },
    });
    const signature = await signWebhookBody(rawBody);
    const res = await fetch(`${API_BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": signature,
      },
      body: rawBody,
    });
    return parseJson<{ status: string }>(res);
  },

  transitionOrder: async (token: string, orderId: string, status: OrderStatus) => {
    const res = await fetch(`${API_BASE_URL}/api/orders/${orderId}/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    return parseJson<OrderDTO>(res);
  },

  pingRiderLocation: async (riderId: string, token: string, lat: number, lng: number) => {
    const res = await fetch(`${API_BASE_URL}/api/riders/${riderId}/location`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ lat, lng }),
    });
    return parseJson<{ ok?: boolean; status?: string }>(res);
  },

  getRiderOffers: async (riderId: string, token: string) => {
    const res = await fetch(`${API_BASE_URL}/api/riders/${riderId}/offers`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseJson<{ offers: RiderOfferDTO[] }>(res);
  },

  acceptOffer: async (riderId: string, offerId: string, token: string) => {
    const res = await fetch(
      `${API_BASE_URL}/api/riders/${riderId}/offers/${offerId}/accept`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return parseJson<{ offerId: string; order: OrderDTO }>(res);
  },

  askSupport: async (token: string, orderId: string, question: string) => {
    const res = await fetch(`${API_BASE_URL}/api/support/ask`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orderId, question }),
    });
    return parseJson<SupportResponse>(res);
  },
};