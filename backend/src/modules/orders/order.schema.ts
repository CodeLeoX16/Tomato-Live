import { z } from "zod";
import { OrderStatus } from "@prisma/client";

export const createOrderSchema = z.object({
  restaurantId: z.string().uuid(),
  total: z.number().positive(),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
  items: z
    .array(
      z.object({
        name: z.string().min(1),
        qty: z.number().int().positive().default(1),
        price: z.number().nonnegative().optional(),
      })
    )
    .default([]),
});

export const updateOrderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
  delayReason: z.string().max(240).optional(),
});