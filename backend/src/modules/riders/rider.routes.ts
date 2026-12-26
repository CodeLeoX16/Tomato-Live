// src/modules/riders/rider.routes.ts
import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { AppError } from "../../common/errors";
import { requireAuth, requireRole } from "../../common/middleware/auth";
import { validateBody } from "../../common/middleware/validate";
import { ingestRiderLocation } from "./location.service";
import { acceptOfferAtomic, getActiveRiderOffers } from "./rider.service";

export const riderRouter = Router();

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

riderRouter.post(
  "/:id/location",
  requireAuth,
  requireRole(Role.RIDER, Role.ADMIN),
  validateBody(locationSchema),
  async (req, res, next) => {
    try {
      if (req.user!.role === Role.RIDER && req.user!.entityId !== req.params.id) {
        throw new AppError(403, "FORBIDDEN", "Riders can only update their own location");
      }
      const result = await ingestRiderLocation(req.params.id, req.body.lat, req.body.lng);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

riderRouter.get(
  "/:id/offers",
  requireAuth,
  requireRole(Role.RIDER, Role.ADMIN),
  async (req, res, next) => {
    try {
      if (req.user!.role === Role.RIDER && req.user!.entityId !== req.params.id) {
        throw new AppError(403, "FORBIDDEN", "Riders can only view their own offers");
      }
      const offers = await getActiveRiderOffers(req.params.id);
      return res.status(200).json({ offers });
    } catch (err) {
      return next(err);
    }
  }
);

riderRouter.post(
  "/:id/offers/:offerId/accept",
  requireAuth,
  requireRole(Role.RIDER, Role.ADMIN),
  async (req, res, next) => {
    try {
      if (req.user!.role === Role.RIDER && req.user!.entityId !== req.params.id) {
        throw new AppError(403, "FORBIDDEN", "Riders can only accept their own offers");
      }
      const result = await acceptOfferAtomic(req.params.id, req.params.offerId);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);