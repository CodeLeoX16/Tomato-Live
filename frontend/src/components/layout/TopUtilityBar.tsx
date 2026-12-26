import { RefreshCw, Terminal } from "lucide-react";
import type { RoleTab } from "../../types/tomato";

interface TopUtilityBarProps {
  activeRole: RoleTab;
  onRoleChange: (role: RoleTab) => void;
  apiHealthy: boolean | null;
  seeding: boolean;
  onSeedActors: () => void;
  logOpen: boolean;
  onToggleLog: () => void;
  logCount: number;
}

const ROLE_LABELS: Array<{ id: RoleTab; label: string }> = [
  { id: "customer", label: "Customer" },
  { id: "restaurant", label: "Kitchen" },
  { id: "rider", label: "Rider" },
];

export function TopUtilityBar({
  activeRole,
  onRoleChange,
  apiHealthy,
  seeding,
  onSeedActors,
  logOpen,
  onToggleLog,
  logCount,
}: TopUtilityBarProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-card)]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-baseline gap-3">
          <span className="font-serif-display text-2xl tracking-tight text-[var(--ink-primary)]">
            Tomato Live
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-2.5 py-0.5 text-xs text-[var(--ink-secondary)]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiHealthy === true
                  ? "bg-[var(--accent-forest)] animate-pulse"
                  : apiHealthy === false
                  ? "bg-[var(--accent-tomato)]"
                  : "bg-[var(--ink-muted)]"
              }`}
            />
            {apiHealthy === true ? "API live" : apiHealthy === false ? "API offline" : "Checking"}
          </span>
        </div>

        <nav
          aria-label="Role switcher"
          className="flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-1"
        >
          {ROLE_LABELS.map((tab) => {
            const active = activeRole === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onRoleChange(tab.id)}
                className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-xs"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSeedActors}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-tomato)] px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-tomato-hover)] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${seeding ? "animate-spin" : ""}`} />
            {seeding ? "Seeding…" : "Seed demo actors"}
          </button>
          <button
            type="button"
            onClick={onToggleLog}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              logOpen
                ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                : "border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Log</span>
            <span className="font-mono-tabular text-xs opacity-80">{logCount}</span>
          </button>
        </div>
      </div>
    </header>
  );
}