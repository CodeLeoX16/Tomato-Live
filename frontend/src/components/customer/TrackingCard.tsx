import { Radio } from "lucide-react";
import { ORDER_STEPS, STATUS_LABEL, shortId, formatINR } from "../../lib/format";
import { StreetGridMap } from "../map/StreetGridMap";
import type { GeoPoint, OrderDTO, OrderStatus } from "../../types/tomato";

interface TrackingCardProps {
  order: OrderDTO | null;
  liveStatus?: OrderStatus;
  etaMinutes?: number | null;
  riderId?: string | null;
  riderLocation?: GeoPoint | null;
  streamConnected: boolean;
}

export function TrackingCard({
  order,
  liveStatus,
  etaMinutes,
  riderId,
  riderLocation,
  streamConnected,
}: TrackingCardProps) {
  const status = liveStatus ?? order?.status;
  const activeStepIdx = status ? ORDER_STEPS.indexOf(status) : -1;

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
            Live tracking
          </h2>
          <p className="font-mono-tabular text-xs text-[var(--ink-secondary)]">
            {order ? `Order ${shortId(order.id)} · ${formatINR(order.total)}` : "Place an order to start tracking"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {etaMinutes != null && (
            <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-1 font-mono-tabular text-xs font-medium text-[var(--ink-primary)]">
              ETA {etaMinutes} min
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${
              streamConnected
                ? "border-[#b7d9c6] bg-[#e9f3ee] text-[var(--accent-forest)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-muted)]"
            }`}
          >
            <Radio className="h-3 w-3" />
            {streamConnected ? "SSE live" : "Idle"}
          </span>
        </div>
      </div>

      {/* Horizontal stepper */}
      <ol className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ORDER_STEPS.map((step, idx) => {
          const done = activeStepIdx >= idx;
          const current = activeStepIdx === idx;
          return (
            <li
              key={step}
              className={`rounded-lg border px-2 py-2 text-center text-[11px] font-medium transition-colors ${
                current
                  ? "border-[var(--accent-tomato)] bg-[#fbece8] text-[var(--accent-tomato)]"
                  : done
                  ? "border-[#b7d9c6] bg-[#e9f3ee]/70 text-[var(--accent-forest)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-muted)]"
              }`}
            >
              {STATUS_LABEL[step]}
            </li>
          );
        })}
      </ol>

      <StreetGridMap
        dropoff={order ? { lat: order.dropoffLat, lng: order.dropoffLng } : undefined}
        rider={riderLocation}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
        <span>
          Status:{" "}
          <strong className="font-medium text-[var(--ink-primary)]">
            {status ? STATUS_LABEL[status] : "—"}
          </strong>
        </span>
        <span className="font-mono-tabular">
          Rider: {shortId(riderId ?? order?.riderId)}
        </span>
      </div>
    </section>
  );
}