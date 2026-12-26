import type { OrderStatus } from "../types/tomato";

export const ORDER_STEPS: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "READY",
  "PICKED_UP",
  "DELIVERED",
];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  READY: "Ready",
  PICKED_UP: "Picked up",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const NEXT_LEGAL_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["ACCEPTED"],
  ACCEPTED: ["READY"],
  READY: [],
  PICKED_UP: [],
  DELIVERED: [],
  CANCELLED: [],
};

export function shortId(id: string | null | undefined): string {
  if (!id) return "—";
  return id.length > 10 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatClock(date = new Date()): string {
  return date.toLocaleTimeString("en-IN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function secondsRemaining(iso: string): number {
  const diff = Math.floor((new Date(iso).getTime() - Date.now()) / 1000);
  return Math.max(0, diff);
}