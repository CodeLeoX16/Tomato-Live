import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { secondsRemaining, shortId } from "../../lib/format";
import type { RiderOfferDTO } from "../../types/tomato";

interface OfferInboxProps {
  offers: RiderOfferDTO[];
  loading: boolean;
  acceptingId: string | null;
  onRefresh: () => void;
  onAccept: (offerId: string) => void;
}

export function OfferInbox({
  offers,
  loading,
  acceptingId,
  onRefresh,
  onAccept,
}: OfferInboxProps) {
  const [, setNow] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
            Offer inbox
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            30-second dispatch window before cascading to the next rider.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {offers.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-paper)] py-8 text-center text-sm text-[var(--ink-muted)]">
          No active offers. Mark a paid order READY in the Kitchen tab.
        </p>
      ) : (
        <div className="space-y-3">
          {offers.map((offer) => {
            const left = secondsRemaining(offer.expires_at);
            const pct = Math.min(100, Math.round((left / 30) * 100));
            return (
              <div
                key={offer.offer_id}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono-tabular text-xs font-medium text-[var(--ink-primary)]">
                      Order {shortId(offer.order_id)}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--ink-secondary)]">
                      Offer {shortId(offer.offer_id)} · {left}s left
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={acceptingId === offer.offer_id || left === 0}
                    onClick={() => onAccept(offer.offer_id)}
                    className="rounded-lg bg-[var(--accent-tomato)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-tomato-hover)] disabled:opacity-45"
                  >
                    {acceptingId === offer.offer_id ? "Accepting…" : "Accept offer"}
                  </button>
                </div>

                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
                  <div
                    className="h-full bg-[var(--accent-tomato)] transition-all duration-700"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}