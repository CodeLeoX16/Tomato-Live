import "dotenv/config";
import { z } from "zod";

const envSchema = z
  .object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6380"),
  BULLMQ_PREFIX: z.string().min(1).default("bull"),
  JWT_SECRET: z.string().min(8).default("super_secret_jwt_key_change_in_prod"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  ENABLE_EVAL_HOOKS: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  PAYMENT_WEBHOOK_SECRET: z.string().default("whsec_aiopen_r2_test"),
  DISPATCH_RADIUS_KM: z.coerce.number().positive().max(100).default(5),
  OFFER_TIMEOUT_SECONDS: z.coerce.number().int().positive().max(600).default(30),
  RIDER_OFFLINE_SECONDS: z.coerce.number().int().positive().max(3600).default(60),
  GEMINI_API_KEY: z.string().optional(),
  })
  .superRefine((config, context) => {
    if (config.NODE_ENV !== "production") return;

    if (config.JWT_SECRET === "super_secret_jwt_key_change_in_prod" || config.JWT_SECRET.length < 32) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "Production JWT_SECRET must be a unique secret of at least 32 characters",
      });
    }
    if (
      config.PAYMENT_WEBHOOK_SECRET === "whsec_aiopen_r2_test" ||
      config.PAYMENT_WEBHOOK_SECRET.length < 32
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["PAYMENT_WEBHOOK_SECRET"],
        message: "Production PAYMENT_WEBHOOK_SECRET must be a unique secret of at least 32 characters",
      });
    }
    if (config.ENABLE_EVAL_HOOKS) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ENABLE_EVAL_HOOKS"],
        message: "Evaluation actor hooks must be disabled in production",
      });
    }
  });

export const env = envSchema.parse(process.env);