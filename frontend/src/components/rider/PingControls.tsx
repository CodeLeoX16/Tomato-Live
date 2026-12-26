import { MapPin } from "lucide-react";
import { shortId } from "../../lib/format";
import type { GeoPoint } from "../../types/tomato";

interface PingControlsProps {
  riderId?: string | null;
  capacity?: number;
  heartbeatEnabled: boolean;
  onToggleHeartbeat: () => void;
  onManualPing: () => void;
  pinging: boolean;
  tick: number;
  lastPoint: GeoPoint;
}

export function PingControls({
  riderId,
  capacity,
  heartbeatEnabled,
  onToggleHeartbeat,
  onManualPing,
  pinging,
  tick,
  lastPoint,
}: PingControlsProps) {
  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
            Rider heartbeat
          </h2>
          <p className="font-mono-tabular text-xs text-[var(--ink-secondary)]">
            {riderId ? `Rider ${shortId(riderId)} · cap ${capacity ?? 2}` : "Seed demo actors first"}
          </p>
        </div>
        <MapPin className="h-4 w-4 text-[var(--ink-muted)]" />
      </div>

      <div className="mb-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-2 font-mono-tabular text-xs text-[var(--ink-secondary)]">
        {lastPoint.lat.toFixed(5)}, {lastPoint.lng.toFixed(5)} · tick #{tick}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!riderId}
          onClick={onToggleHeartbeat}
          className={`flex-1 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-45 ${
            heartbeatEnabled
              ? "bg-[var(--accent-forest)] text-white"
              : "bg-[var(--ink-primary)] text-white"
          }`}
        >
          {heartbeatEnabled ? "Auto ping ON (5s)" : "Start 5s auto ping"}
        </button>

        <button
          type="button"
          disabled={!riderId || pinging}
          onClick={onManualPing}
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3.5 py-2 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-45"
        >
          {pinging ? "Pinging…" : "Ping once"}
        </button>
      </div>
    </section>
  );
}