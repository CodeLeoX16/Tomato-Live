import { haversineKm } from "../../common/geo";

export interface ScoringContext {
  distanceKm: number;
  activeLoad: number;
  reservedLoad?: number;
  capacity: number;
  pendingReadyOrders: number;
  onlineRidersCount: number;
  riderActiveOrderDropoff?: { lat: number; lng: number } | null;
  orderDropoff: { lat: number; lng: number };
}

export function computeSurgeMultiplier(pendingReadyOrders: number, onlineRidersCount: number): number {
  const ratio = pendingReadyOrders / Math.max(1, onlineRidersCount);
  if (ratio >= 2.0) return 1.5;
  if (ratio >= 1.2) return 1.25;
  return 1.0;
}

export function scoreRiderCandidate(ctx: ScoringContext): {
  eligible: boolean;
  score: number;
  isBatched: boolean;
} {
  const effectiveLoad = ctx.activeLoad + (ctx.reservedLoad ?? 0);
  if (effectiveLoad >= ctx.capacity) {
    return { eligible: false, score: Number.POSITIVE_INFINITY, isBatched: false };
  }

  let isBatched = false;
  let detourPenalty = 0;

  // Bonus: allow batching a 2nd order only if dropoffs are close (low detour)
  if (effectiveLoad > 0 && ctx.riderActiveOrderDropoff) {
    const dropoffGapKm = haversineKm(
      ctx.riderActiveOrderDropoff.lat,
      ctx.riderActiveOrderDropoff.lng,
      ctx.orderDropoff.lat,
      ctx.orderDropoff.lng
    );
    if (dropoffGapKm > 2.5) {
      return { eligible: false, score: Number.POSITIVE_INFINITY, isBatched: false };
    }
    isBatched = true;
    detourPenalty = dropoffGapKm * 0.6;
  }

  const surge = computeSurgeMultiplier(ctx.pendingReadyOrders, ctx.onlineRidersCount);
  const loadPenalty = effectiveLoad * 1.5;
  const score = ctx.distanceKm * surge + detourPenalty + loadPenalty;

  return { eligible: true, score, isBatched };
}