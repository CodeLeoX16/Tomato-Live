import { API_BASE_URL } from "./api";
import type { TrackEvent } from "../types/tomato";

export function subscribeOrderStream(params: {
  orderId: string;
  token: string;
  onEvent: (event: TrackEvent) => void;
  onStatus?: (connected: boolean) => void;
  onError?: (err: string) => void;
}): () => void {
  const controller = new AbortController();
  let stopped = false;

  const connect = async () => {
    while (!stopped) {
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/orders/${params.orderId}/track`,
          {
            method: "GET",
            headers: {
              Accept: "text/event-stream",
              Authorization: `Bearer ${params.token}`,
            },
            signal: controller.signal,
          }
        );

        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }

        params.onStatus?.(true);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() || "";

          for (const chunk of chunks) {
            const eventName = chunk
              .split("\n")
              .find((line) => line.startsWith("event:"))
              ?.slice(6)
              .trim();
            const dataLine = chunk
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            const raw = dataLine.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            try {
              const event = JSON.parse(raw) as TrackEvent;
              params.onEvent({ ...event, event: event.event ?? eventName });
            } catch {
              // ignore heartbeat/non-JSON comments
            }
          }
        }
      } catch (err) {
        if (stopped || controller.signal.aborted) break;
        params.onStatus?.(false);
        params.onError?.(err instanceof Error ? err.message : "SSE disconnected");
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
  };

  void connect();

  return () => {
    stopped = true;
    controller.abort();
  };
}