import { Router } from "express";
import { validateBody } from "../../common/middleware/validate";
import { loginSchema, registerSchema } from "./auth.schema";
import { loginUser, registerUser } from "./auth.service";

export const authRouter = Router();

authRouter.post("/register", validateBody(registerSchema), async (req, res, next) => {
  try {
    const session = await registerUser(req.body);
    return res.status(201).json(session);
  } catch (err) {
    return next(err);
  }
});

authRouter.post("/login", validateBody(loginSchema), async (req, res, next) => {
  try {
    const session = await loginUser(req.body);
    return res.status(200).json(session);
  } catch (err) {
    return next(err);
  }
});