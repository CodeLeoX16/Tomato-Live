import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { GeoPoint } from "../types/tomato";

const CENTER: GeoPoint = { lat: 22.5726, lng: 88.3639 };

export function useRiderHeartbeat(params: {
  riderId?: string | null;
  token?: string | null;
  enabled: boolean;
  onPing?: (point: GeoPoint, tick: number) => void;
  onError?: (msg: string) => void;
}) {
  const [tick, setTick] = useState(0);
  const [lastPoint, setLastPoint] = useState<GeoPoint>(CENTER);
  const [lastPingAt, setLastPingAt] = useState<number | null>(null);
  const [pinging, setPinging] = useState(false);
  const tickRef = useRef(0);

  const sendOnce = async () => {
    if (!params.riderId || !params.token) return;
    tickRef.current += 1;
    const currentTick = tickRef.current;
    const angle = currentTick * 0.35;
    const radius = 0.008;
    const point: GeoPoint = {
      lat: Number((CENTER.lat + Math.sin(angle) * radius).toFixed(6)),
      lng: Number((CENTER.lng + Math.cos(angle) * radius).toFixed(6)),
    };

    setPinging(true);
    try {
      await api.pingRiderLocation(params.riderId, params.token, point.lat, point.lng);
      setTick(currentTick);
      setLastPoint(point);
      setLastPingAt(Date.now());
      params.onPing?.(point, currentTick);
    } catch (err) {
      params.onError?.(err instanceof Error ? err.message : "Ping failed");
    } finally {
      setPinging(false);
    }
  };

  useEffect(() => {
    if (!params.enabled || !params.riderId || !params.token) return;
    void sendOnce();
    const id = window.setInterval(() => {
      void sendOnce();
    }, 5000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.enabled, params.riderId, params.token]);

  return { tick, lastPoint, lastPingAt, pinging, sendOnce };
}