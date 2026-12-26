import { ChefHat } from "lucide-react";
import { NEXT_LEGAL_TRANSITIONS, STATUS_LABEL, shortId, formatINR } from "../../lib/format";
import type { OrderDTO, OrderStatus } from "../../types/tomato";

interface KitchenQueueProps {
  order: OrderDTO | null;
  liveStatus?: OrderStatus;
  paymentSucceeded: boolean;
  transitioning: boolean;
  onTransition: (next: OrderStatus) => void;
}

export function KitchenQueue({
  order,
  liveStatus,
  paymentSucceeded,
  transitioning,
  onTransition,
}: KitchenQueueProps) {
  const status = liveStatus ?? order?.status;
  const nextSteps = status ? NEXT_LEGAL_TRANSITIONS[status] : [];

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
            Kitchen queue
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Only legal state transitions are enabled for the current order status.
          </p>
        </div>
        <ChefHat className="h-4 w-4 text-[var(--ink-muted)]" />
      </div>

      {!order ? (
        <p className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-paper)] py-10 text-center text-sm text-[var(--ink-muted)]">
          No active order yet. Place and pay an order in the Customer tab.
        </p>
      ) : (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono-tabular text-xs text-[var(--ink-muted)]">
                {shortId(order.id)}
              </p>
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                Order total · <span className="font-mono-tabular">{formatINR(order.total)}</span>
              </p>
            </div>
            <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 py-1 text-xs font-medium text-[var(--ink-primary)]">
              {status ? STATUS_LABEL[status] : "—"}
            </span>
          </div>

          {status === "PLACED" && !paymentSucceeded && (
            <p className="mt-3 text-xs text-[var(--accent-amber)]">
              Payment webhook required before the kitchen can accept this order.
            </p>
          )}
          {status === "PLACED" && paymentSucceeded && (
            <p className="mt-3 text-xs text-[var(--accent-forest)]">
              Payment confirmed — the kitchen can accept this order.
            </p>
          )}

          {status === "READY" && (
            <p className="mt-3 text-xs text-[var(--accent-forest)]">
              BullMQ dispatch job enqueued — switch to the Rider tab to accept the offer.
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {nextSteps.map((next) => (
              <button
                key={next}
                type="button"
                disabled={transitioning || (next === "ACCEPTED" && !paymentSucceeded)}
                onClick={() => onTransition(next)}
                className="rounded-lg bg-[var(--accent-tomato)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-tomato-hover)] disabled:opacity-50"
              >
                {transitioning ? "Updating…" : `Mark ${STATUS_LABEL[next]}`}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}