import type { GeoPoint } from "../../types/tomato";

interface StreetGridMapProps {
  pickup?: GeoPoint;
  dropoff?: GeoPoint;
  rider?: GeoPoint | null;
}

const DEFAULT_PICKUP: GeoPoint = { lat: 22.5726, lng: 88.3639 };
const DEFAULT_DROPOFF: GeoPoint = { lat: 22.581, lng: 88.374 };

function toSvgCoords(point: GeoPoint) {
  const minLat = 22.562;
  const maxLat = 22.592;
  const minLng = 88.352;
  const maxLng = 88.386;
  const x = ((point.lng - minLng) / (maxLng - minLng)) * 360 + 20;
  const y = 200 - ((point.lat - minLat) / (maxLat - minLat)) * 160;
  return {
    x: Math.max(24, Math.min(376, x)),
    y: Math.max(24, Math.min(196, y)),
  };
}

export function StreetGridMap({
  pickup = DEFAULT_PICKUP,
  dropoff = DEFAULT_DROPOFF,
  rider,
}: StreetGridMapProps) {
  const p = toSvgCoords(pickup);
  const d = toSvgCoords(dropoff);
  const r = rider ? toSvgCoords(rider) : null;

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[#f2ede3]">
      <svg
        viewBox="0 0 400 220"
        className="h-52 w-full block"
        role="img"
        aria-label="Live delivery street grid"
      >
        {/* Subtle city blocks */}
        <g stroke="#e3dbc9" strokeWidth="1.2">
          {[40, 80, 120, 160, 200, 240, 280, 320, 360].map((x) => (
            <line key={`v-${x}`} x1={x} y1={0} x2={x} y2={220} />
          ))}
          {[36, 74, 112, 150, 188].map((y) => (
            <line key={`h-${y}`} x1={0} y1={y} x2={400} y2={y} />
          ))}
        </g>

        {/* Planned leg */}
        <line
          x1={p.x}
          y1={p.y}
          x2={d.x}
          y2={d.y}
          stroke="#5c564d"
          strokeWidth="2"
          strokeDasharray="5 5"
        />

        {/* Active rider leg */}
        {r && (
          <line
            x1={r.x}
            y1={r.y}
            x2={d.x}
            y2={d.y}
            stroke="#c84b31"
            strokeWidth="2.5"
          />
        )}

        {/* Pickup */}
        <circle cx={p.x} cy={p.y} r="6" fill="#1f1d1a" />
        <text x={p.x + 10} y={p.y + 4} fontSize="10" fill="#1f1d1a" fontWeight="600">
          Kitchen
        </text>

        {/* Dropoff */}
        <circle cx={d.x} cy={d.y} r="6" fill="#2d6a4f" />
        <text x={d.x + 10} y={d.y + 4} fontSize="10" fill="#2d6a4f" fontWeight="600">
          Dropoff
        </text>

        {/* Rider */}
        {r && (
          <g>
            <circle cx={r.x} cy={r.y} r="11" fill="#c84b31" fillOpacity="0.18" />
            <circle cx={r.x} cy={r.y} r="5.5" fill="#c84b31" stroke="#fffdf9" strokeWidth="1.5" />
            <text x={r.x + 10} y={r.y - 6} fontSize="10" fill="#c84b31" fontWeight="600">
              Rider
            </text>
          </g>
        )}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-card)] px-3.5 py-2 text-xs text-[var(--ink-secondary)]">
        <span>Kolkata central corridor</span>
        <span className="font-mono-tabular">
          {rider
            ? `${rider.lat.toFixed(4)}, ${rider.lng.toFixed(4)}`
            : "Awaiting rider ping"}
        </span>
      </div>
    </div>
  );
}