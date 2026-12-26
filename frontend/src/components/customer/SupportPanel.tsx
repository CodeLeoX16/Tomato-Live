import { useState } from "react";
import { MessageSquare } from "lucide-react";
import type { SupportResponse } from "../../types/tomato";

interface SupportPanelProps {
  disabled: boolean;
  loading: boolean;
  response: SupportResponse | null;
  onAsk: (question: string) => void;
}

export function SupportPanel({ disabled, loading, response, onAsk }: SupportPanelProps) {
  const [question, setQuestion] = useState("Why is my order delayed?");

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
          Order support
        </h2>
        <MessageSquare className="h-4 w-4 text-[var(--ink-muted)]" />
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) onAsk(question.trim());
        }}
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about ETA, delay, or rider status…"
          className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-2 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--accent-tomato)]"
        />
        <button
          type="submit"
          disabled={disabled || loading}
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--ink-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-45"
        >
          {loading ? "Asking…" : "Ask"}
        </button>
      </form>

      {response && (
        <div className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3 text-sm">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            {response.delayClassification && (
              <span className="rounded bg-[#fbece8] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--accent-tomato)]">
                {response.delayClassification}
              </span>
            )}
          </div>
          <p className="text-[var(--ink-primary)]">{response.answer}</p>
        </div>
      )}
    </section>
  );
}