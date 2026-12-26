import { OrderStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { AppError } from "../../common/errors";
import { estimateEtaMinutes, haversineKm } from "../../common/geo";
import { publishOrderEvent } from "../tracking/tracking.bus";

export async function ingestRiderLocation(riderId: string, lat: number, lng: number) {
  const rider = await prisma.rider.findUnique({ where: { id: riderId } });
  if (!rider) {
    throw new AppError(404, "RIDER_NOT_FOUND", "Rider not found");
  }

  const now = new Date();
  const updateResults = await redis
    .multi()
    .geoadd("riders:geo", lng, lat, riderId)
    .setex(`rider:online:${riderId}`, env.RIDER_OFFLINE_SECONDS, "1")
    .hset(
      `rider:meta:${riderId}`,
      "lat",
      String(lat),
      "lng",
      String(lng),
      "updatedAt",
      now.toISOString()
    )
    .exec();
  if (!updateResults) throw new Error("Redis returned no results for rider location update");
  for (const [error] of updateResults) {
    if (error) throw error;
  }

  // Keep Postgres snapshot loosely synced for diagnostics without blocking hot path
  await prisma.rider.update({
    where: { id: riderId },
    data: { lat, lng, lastPingAt: now },
  });

  // Push live position + updated ETA to customers with active orders on this rider
  const activeOrders = await prisma.order.findMany({
    where: {
      riderId,
      status: { in: [OrderStatus.ACCEPTED, OrderStatus.READY, OrderStatus.PICKED_UP] },
    },
    include: { restaurant: true },
  });

  for (const order of activeOrders) {
    const targetLat = order.status === OrderStatus.PICKED_UP ? order.dropoffLat : order.restaurant.lat;
    const targetLng = order.status === OrderStatus.PICKED_UP ? order.dropoffLng : order.restaurant.lng;
    const distKm = haversineKm(lat, lng, targetLat, targetLng);
    const etaMinutes = estimateEtaMinutes(distKm);

    await prisma.order.update({
      where: { id: order.id },
      data: { etaMinutes },
    });

    await publishOrderEvent(order.id, "rider.location", {
      riderId,
      lat,
      lng,
      etaMinutes,
      status: order.status,
    });
  }

  return { riderId, lat, lng, onlineTtlSeconds: env.RIDER_OFFLINE_SECONDS };
}

export async function findCandidateRiders(
  lat: number,
  lng: number,
  radiusKm: number,
  count?: number
) {
  if (count !== undefined && count <= 0) return [];
  const geoCount = await redis.zcard("riders:geo");
  if (geoCount === 0) return [];

  const raw = (await redis.georadius(
    "riders:geo",
    lng,
    lat,
    radiusKm,
    "km",
    "WITHDIST",
    "ASC",
    "COUNT",
    geoCount
  )) as Array<[string, string] | string>;

  if (raw.length === 0) return [];
  const entries = raw.map((entry) => ({
    riderId: Array.isArray(entry) ? entry[0] : entry,
    distanceKm: Array.isArray(entry) ? Number(entry[1]) : 0,
  }));
  const filtered = await redis.eval(
    `local candidates = {}
    for i = 1, #ARGV, 2 do
      local riderId = ARGV[i]
      if redis.call('EXISTS', 'rider:online:' .. riderId) == 1 then
        table.insert(candidates, riderId)
        table.insert(candidates, ARGV[i + 1])
      else
        redis.call('ZREM', KEYS[1], riderId)
      end
    end
    return candidates`,
    1,
    "riders:geo",
    ...entries.flatMap((entry) => [entry.riderId, String(entry.distanceKm)])
  );
  if (!Array.isArray(filtered) || filtered.length % 2 !== 0) {
    throw new Error("Redis returned invalid rider availability results");
  }

  const candidates: Array<{ riderId: string; distanceKm: number }> = [];

  for (let index = 0; index < filtered.length; index += 2) {
    const riderId = String(filtered[index]);
    const distanceKm = Number(filtered[index + 1]);
    candidates.push({
      riderId,
      distanceKm: Number.isFinite(distanceKm) ? distanceKm : 0,
    });
    if (count !== undefined && candidates.length >= count) break;
  }

  return candidates;
}