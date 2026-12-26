import { useEffect, useState } from "react";
import { subscribeOrderStream } from "../lib/sse";
import type { GeoPoint, OrderStatus, PaymentStatus, TrackEvent } from "../types/tomato";

export interface OrderStreamState {
  connected: boolean;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  etaMinutes?: number | null;
  riderId?: string | null;
  riderLocation?: GeoPoint | null;
  lastError?: string | null;
}

export function useOrderStream(params: {
  orderId?: string | null;
  token?: string | null;
  initialStatus?: OrderStatus;
  initialPaymentStatus?: PaymentStatus;
  initialEta?: number | null;
  initialRiderId?: string | null;
  onLog?: (title: string, detail?: string) => void;
}) {
  const [state, setState] = useState<OrderStreamState>({
    connected: false,
    status: params.initialStatus,
    paymentStatus: params.initialPaymentStatus,
    etaMinutes: params.initialEta,
    riderId: params.initialRiderId,
    riderLocation: null,
    lastError: null,
  });

  useEffect(() => {
    setState((prev) => ({
      ...prev,
      status: params.initialStatus ?? prev.status,
      paymentStatus: params.initialPaymentStatus ?? prev.paymentStatus,
      etaMinutes: params.initialEta ?? prev.etaMinutes,
      riderId: params.initialRiderId ?? prev.riderId,
    }));
  }, [
    params.orderId,
    params.initialStatus,
    params.initialPaymentStatus,
    params.initialEta,
    params.initialRiderId,
  ]);

  useEffect(() => {
    if (!params.orderId || !params.token) {
      setState((prev) => ({ ...prev, connected: false }));
      return;
    }

    const unsubscribe = subscribeOrderStream({
      orderId: params.orderId,
      token: params.token,
      onStatus: (connected) => {
        setState((prev) => ({ ...prev, connected }));
      },
      onError: (err) => {
        setState((prev) => ({ ...prev, lastError: err }));
      },
      onEvent: (event: TrackEvent) => {
        setState((prev) => ({
          ...prev,
          status: event.status ?? prev.status,
          paymentStatus: event.paymentStatus ?? prev.paymentStatus,
          etaMinutes:
            event.etaMinutes !== undefined ? event.etaMinutes : prev.etaMinutes,
          riderId: event.riderId !== undefined ? event.riderId : prev.riderId,
          riderLocation:
            event.riderLocation !== undefined
              ? event.riderLocation
              : event.lat !== undefined && event.lng !== undefined
              ? { lat: event.lat, lng: event.lng }
              : prev.riderLocation,
          lastError: null,
        }));
        params.onLog?.(
          `SSE ${event.event || event.status || "update"}`,
          event.etaMinutes != null ? `ETA ${event.etaMinutes}m` : undefined
        );
      },
    });

    return () => {
      unsubscribe();
    };
  }, [params.orderId, params.token, params.onLog]);

  return state;
}