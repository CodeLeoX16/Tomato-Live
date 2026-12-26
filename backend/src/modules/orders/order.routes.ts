import { Router } from "express";
import { Role } from "@prisma/client";
import { AppError } from "../../common/errors";
import { requireAuth, requireRole } from "../../common/middleware/auth";
import { validateBody } from "../../common/middleware/validate";
import { createOrderSchema, updateOrderStatusSchema } from "./order.schema";
import { createOrderIdempotent, getOrderById, transitionOrderStatus } from "./order.service";
import { assertCanReadOrder } from "./order.authorization";
import { enqueueDispatch } from "../dispatch/dispatch.queue";

export const orderRouter = Router();

orderRouter.post(
  "/",
  requireAuth,
  requireRole(Role.CUSTOMER, Role.ADMIN),
  validateBody(createOrderSchema),
  async (req, res, next) => {
    try {
      const idemHeader = req.header("Idempotency-Key")?.trim();
      if (!idemHeader) {
        throw new AppError(400, "MISSING_IDEMPOTENCY_KEY", "Idempotency-Key header is required");
      }

      const customerId = req.user!.role === Role.CUSTOMER ? req.user!.sub : (req.body.customerId ?? req.user!.sub);
      const { order, replay } = await createOrderIdempotent({
        customerId,
        idempotencyKey: idemHeader,
        restaurantId: req.body.restaurantId,
        total: req.body.total,
        dropoffLat: req.body.dropoffLat,
        dropoffLng: req.body.dropoffLng,
        items: req.body.items,
      });

      return res.status(replay ? 200 : 201).json(order);
    } catch (err) {
      return next(err);
    }
  }
);

orderRouter.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const order = await getOrderById(req.params.id);
    assertCanReadOrder(req.user!, order);
    return res.status(200).json(order);
  } catch (err) {
    return next(err);
  }
});

orderRouter.post(
  "/:id/status",
  requireAuth,
  requireRole(Role.CUSTOMER, Role.RESTAURANT, Role.RIDER, Role.ADMIN),
  validateBody(updateOrderStatusSchema),
  async (req, res, next) => {
    try {
      const order = await transitionOrderStatus(req.params.id, req.body.status, {
        actor: req.user!,
        delayReason: req.body.delayReason,
        onReady: async (readyOrderId) => {
          await enqueueDispatch(readyOrderId);
        },
      });
      return res.status(200).json(order);
    } catch (err) {
      return next(err);
    }
  }
);