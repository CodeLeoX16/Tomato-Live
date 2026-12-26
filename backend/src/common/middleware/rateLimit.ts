import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { AppError } from "../errors";

function getRateLimitSubject(req: Request): string | undefined {
  if (req.user?.sub) return req.user.sub;

  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) return undefined;

  try {
    const payload = jwt.verify(authorization.slice(7), env.JWT_SECRET);
    return typeof payload === "object" && typeof payload.sub === "string" ? payload.sub : undefined;
  } catch (error: unknown) {
    if (error instanceof jwt.JsonWebTokenError) return undefined;
    throw error;
  }
}

export function rateLimit(opts: { windowSeconds: number; max: number; keyPrefix: string }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identifier = getRateLimitSubject(req) || req.ip || "anon";
      const key = `rl:${opts.keyPrefix}:${identifier}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, opts.windowSeconds);
      }

      res.setHeader("X-RateLimit-Limit", String(opts.max));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, opts.max - count)));

      if (count > opts.max) {
        return next(new AppError(429, "RATE_LIMITED", "Too many requests, slow down"));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}