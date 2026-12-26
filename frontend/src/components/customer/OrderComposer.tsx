import { useState } from "react";
import { CreditCard, ShoppingBag } from "lucide-react";
import { formatINR } from "../../lib/format";

interface OrderComposerProps {
  disabled: boolean;
  creating: boolean;
  paying: boolean;
  hasUnpaidOrder: boolean;
  unpaidOrderTotal?: number;
  onCreateOrder: (itemName: string, total: number) => void;
  onPayOrder: () => void;
}

const PRESETS = [
  { name: "Kolkata Chicken Biryani", total: 299 },
  { name: "Paneer Butter Masala + Naan", total: 249 },
  { name: "Smoked Tomato Basil Pizza", total: 349 },
];

export function OrderComposer({
  disabled,
  creating,
  paying,
  hasUnpaidOrder,
  unpaidOrderTotal,
  onCreateOrder,
  onPayOrder,
}: OrderComposerProps) {
  const [selected, setSelected] = useState(0);
  const item = PRESETS[selected];

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
            New order
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Uses an automatic <span className="font-mono-tabular">Idempotency-Key</span> header.
          </p>
        </div>
        <ShoppingBag className="h-4 w-4 text-[var(--ink-muted)]" />
      </div>

      <div className="space-y-2">
        {PRESETS.map((p, idx) => (
          <button
            key={p.name}
            type="button"
            onClick={() => setSelected(idx)}
            className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
              selected === idx
                ? "border-[var(--accent-tomato)] bg-[#fbece8]/50 text-[var(--ink-primary)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <span className="font-medium">{p.name}</span>
            <span className="font-mono-tabular text-xs font-medium text-[var(--ink-primary)]">
              {formatINR(p.total)}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || creating}
          onClick={() => onCreateOrder(item.name, item.total)}
          className="flex-1 rounded-lg bg-[var(--ink-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-45"
        >
          {creating ? "Placing…" : `Place order · ${formatINR(item.total)}`}
        </button>

        {hasUnpaidOrder && (
          <button
            type="button"
            disabled={paying}
            onClick={onPayOrder}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-forest)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <CreditCard className="h-4 w-4" />
            {paying ? "Signing…" : `Pay ${unpaidOrderTotal ? formatINR(unpaidOrderTotal) : ""}`}
          </button>
        )}
      </div>
    </section>
  );
}