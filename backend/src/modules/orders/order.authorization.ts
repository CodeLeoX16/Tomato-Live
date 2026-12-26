import { OrderStatus, Role, type Order } from "@prisma/client";
import { AppError } from "../../common/errors";
import type { AuthUser } from "../../common/middleware/auth";

type OrderOwner = Pick<Order, "customerId" | "restaurantId" | "riderId">;
type OrderTransitionTarget = OrderOwner & Pick<Order, "status">;

export function assertCanReadOrder(user: AuthUser, order: OrderOwner): void {
  const allowed =
    user.role === Role.ADMIN ||
    (user.role === Role.CUSTOMER && order.customerId === user.sub) ||
    (user.role === Role.RESTAURANT && order.restaurantId === user.entityId) ||
    (user.role === Role.RIDER && order.riderId === user.entityId);

  if (!allowed) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
}

export function assertCanTransitionOrder(
  user: AuthUser,
  order: OrderTransitionTarget,
  nextStatus: OrderStatus
): void {
  assertCanReadOrder(user, order);
  if (user.role === Role.ADMIN) return;

  const allowed =
    (user.role === Role.CUSTOMER &&
      nextStatus === OrderStatus.CANCELLED &&
      (order.status === OrderStatus.PLACED || order.status === OrderStatus.ACCEPTED)) ||
    (user.role === Role.RESTAURANT &&
      (nextStatus === OrderStatus.ACCEPTED ||
        nextStatus === OrderStatus.READY ||
        nextStatus === OrderStatus.CANCELLED)) ||
    (user.role === Role.RIDER &&
      (nextStatus === OrderStatus.PICKED_UP ||
        nextStatus === OrderStatus.DELIVERED ||
        nextStatus === OrderStatus.CANCELLED));

  if (!allowed) {
    throw new AppError(403, "FORBIDDEN", "This role cannot perform that order transition");
  }
}
