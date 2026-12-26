import { X } from "lucide-react";
import type { LogEntry } from "../../types/tomato";

interface ActivityDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: LogEntry[];
  onClear: () => void;
}

const KIND_STYLE: Record<LogEntry["kind"], string> = {
  HTTP: "text-[var(--ink-primary)] bg-[var(--bg-muted)]",
  SSE: "text-[var(--accent-forest)] bg-[#e9f3ee]",
  INFO: "text-[var(--ink-secondary)] bg-[var(--bg-paper)]",
  ERROR: "text-[var(--accent-tomato)] bg-[#fbece8]",
};

export function ActivityDrawer({ open, onClose, entries, onClear }: ActivityDrawerProps) {
  if (!open) return null;

  return (
    <aside className="fixed bottom-4 right-4 z-30 flex max-h-[70vh] w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] shadow-lg">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
          API &amp; SSE Activity
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClear}
            className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity log"
            className="rounded p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {entries.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--ink-muted)]">
            No events recorded yet. Seed actors or place an order.
          </p>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className="rounded-lg border border-[var(--border-hairline)]/70 bg-[var(--bg-paper)] px-3 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-medium ${KIND_STYLE[entry.kind]}`}>
                    {entry.kind}
                  </span>
                  <span className="font-medium text-[var(--ink-primary)]">{entry.title}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                  {entry.time}
                </span>
              </div>
              {entry.detail && (
                <p className="mt-1 break-all font-mono-tabular text-[11px] text-[var(--ink-secondary)]">
                  {entry.detail}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}