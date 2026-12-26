import crypto from "crypto";
import { Role } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { signToken } from "../../common/middleware/auth";

export interface EvalActorsInput {
  riders: number;
  restaurants: number;
  customers: number;
  near: { lat: number; lng: number };
  rider_capacity?: number;
}

export async function createEvalActors(input: EvalActorsInput) {
  const capacity = input.rider_capacity ?? 2;
  const tag = crypto.randomUUID().slice(0, 8);
  const now = new Date();

  const riders: Array<{ id: string; token: string; capacity: number }> = [];
  const restaurants: Array<{ id: string; token: string }> = [];
  const customers: Array<{ id: string; token: string }> = [];

  const pipeline = redis.pipeline();

  for (let i = 0; i < input.riders; i++) {
    const lat = input.near.lat + (Math.random() - 0.5) * 0.01;
    const lng = input.near.lng + (Math.random() - 0.5) * 0.01;

    const user = await prisma.user.create({
      data: {
        email: `rider-${tag}-${i}@eval.tomato.local`,
        name: `Eval Rider ${i + 1}`,
        role: Role.RIDER,
        rider: {
          create: { capacity, lat, lng, lastPingAt: now },
        },
      },
      include: { rider: true },
    });

    const rider = user.rider!;
    pipeline.geoadd("riders:geo", lng, lat, rider.id);
    pipeline.setex(`rider:online:${rider.id}`, env.RIDER_OFFLINE_SECONDS, "1");
    pipeline.hset(`rider:meta:${rider.id}`, "lat", String(lat), "lng", String(lng), "updatedAt", now.toISOString());

    riders.push({
      id: rider.id,
      token: signToken({ sub: user.id, role: Role.RIDER, entityId: rider.id }),
      capacity: rider.capacity,
    });
  }

  for (let i = 0; i < input.restaurants; i++) {
    const lat = input.near.lat + (Math.random() - 0.5) * 0.005;
    const lng = input.near.lng + (Math.random() - 0.5) * 0.005;

    const user = await prisma.user.create({
      data: {
        email: `rest-${tag}-${i}@eval.tomato.local`,
        name: `Eval Restaurant ${i + 1}`,
        role: Role.RESTAURANT,
        restaurant: {
          create: { name: `Tomato Kitchen ${i + 1}`, lat, lng },
        },
      },
      include: { restaurant: true },
    });

    const restaurant = user.restaurant!;
    restaurants.push({
      id: restaurant.id,
      token: signToken({ sub: user.id, role: Role.RESTAURANT, entityId: restaurant.id }),
    });
  }

  for (let i = 0; i < input.customers; i++) {
    const user = await prisma.user.create({
      data: {
        email: `cust-${tag}-${i}@eval.tomato.local`,
        name: `Eval Customer ${i + 1}`,
        role: Role.CUSTOMER,
      },
    });

    customers.push({
      id: user.id,
      token: signToken({ sub: user.id, role: Role.CUSTOMER, entityId: user.id }),
    });
  }

  await pipeline.exec();
  return { riders, restaurants, customers };
}