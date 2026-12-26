import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { AppError } from "../../common/errors";
import { validateBody } from "../../common/middleware/validate";
import { createEvalActors } from "./eval.service";

export const evalRouter = Router();

const actorsSchema = z.object({
  riders: z.number().int().min(0).max(500).default(1),
  restaurants: z.number().int().min(0).max(100).default(1),
  customers: z.number().int().min(0).max(500).default(1),
  near: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  rider_capacity: z.number().int().min(1).max(10).default(2),
});

evalRouter.post("/actors", validateBody(actorsSchema), async (req, res, next) => {
  try {
    if (!env.ENABLE_EVAL_HOOKS) {
      throw new AppError(403, "EVAL_DISABLED", "Eval hooks are disabled on this deployment");
    }
    const result = await createEvalActors(req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});