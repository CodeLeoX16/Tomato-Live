// src/app.ts
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./common/logger";
import { AppError } from "./common/errors";
import { rateLimit } from "./common/middleware/rateLimit";
import { errorHandler } from "./common/middleware/errorHandler";
import { mountDocs } from "./config/swagger";
import { authRouter } from "./modules/auth/auth.routes";
import { evalRouter } from "./modules/eval/eval.routes";
import { orderRouter } from "./modules/orders/order.routes";
import { paymentRouter } from "./modules/payments/payment.routes";
import { riderRouter } from "./modules/riders/rider.routes";
import { trackingRouter } from "./modules/tracking/tracking.routes";
import { supportRouter } from "./modules/support/support.routes";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(pinoHttp({ logger }));

  // Mount raw-body webhook route BEFORE express.json()
  app.use("/api/payments", paymentRouter);

  app.use(express.json({ limit: "1mb" }));

  // Bonus: Redis sliding-window rate limiting on API routes
  app.use("/api", rateLimit({ windowSeconds: 60, max: 600, keyPrefix: "api" }));

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "tomato-live-backend" });
  });

  mountDocs(app);

  app.use("/api/eval", evalRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/orders", trackingRouter);
  app.use("/api/orders", orderRouter);
  app.use("/api/riders", riderRouter);
  app.use("/api/support", supportRouter);

  app.use((req, _res, next) => {
    next(new AppError(404, "NOT_FOUND", `No route for ${req.method} ${req.path}`));
  });
  app.use(errorHandler);
  return app;
}