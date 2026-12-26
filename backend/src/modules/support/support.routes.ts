// src/modules/support/support.routes.ts
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../common/middleware/auth";
import { validateBody } from "../../common/middleware/validate";
import { answerSupportQuestion } from "./support.service";

export const supportRouter = Router();

const askSchema = z.object({
  orderId: z.string().uuid(),
  question: z.string().min(1).max(500),
});

supportRouter.post("/ask", requireAuth, validateBody(askSchema), async (req, res, next) => {
  try {
    const result = await answerSupportQuestion(req.body.orderId, req.body.question, req.user!);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});