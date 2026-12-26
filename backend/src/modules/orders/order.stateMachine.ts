import { OrderStatus } from "@prisma/client";
import { AppError } from "../../common/errors";

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: [OrderStatus.ACCEPTED, OrderStatus.CANCELLED],
  ACCEPTED: [OrderStatus.READY, OrderStatus.CANCELLED],
  READY: [OrderStatus.PICKED_UP, OrderStatus.CANCELLED],
  PICKED_UP: [OrderStatus.DELIVERED],
  DELIVERED: [],
  CANCELLED: [],
};

export function assertValidTransition(current: OrderStatus, next: OrderStatus): void {
  if (current === next) return;
  const allowed = ALLOWED_TRANSITIONS[current] ?? [];
  if (!allowed.includes(next)) {
    throw new AppError(
      409,
      "INVALID_ORDER_TRANSITION",
      `Cannot transition order from ${current} to ${next}`
    );
  }
}