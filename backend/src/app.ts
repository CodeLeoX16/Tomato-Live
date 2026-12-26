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

function parseAllowedOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN || process.env.FRONTEND_URL || "";
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function createApp() {
  const app = express();
  const allowedOrigins = parseAllowedOrigins();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server, curl, health checks, or when no allowlist is configured
        if (!origin || allowedOrigins.length === 0) {
          return callback(null, true);
        }
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new AppError(403, "CORS_FORBIDDEN", `Origin ${origin} is not allowed`));
      },
      credentials: true,
    })
  );
  app.use(pinoHttp({ logger }));

  // Mount raw-body webhook route BEFORE express.json()
  app.use("/api/payments", paymentRouter);

  app.use(express.json({ limit: "1mb" }));

  // Bonus: Redis sliding-window rate limiting on API routes
  app.use("/api", rateLimit({ windowSeconds: 60, max: 600, keyPrefix: "api" }));

  app.get("/", (_req, res) => {
    res.status(200).json({
      service: "tomato-live-backend",
      status: "ok",
      health: "/health",
      docs: "/docs",
      openapi: "/openapi.json",
    });
  });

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
