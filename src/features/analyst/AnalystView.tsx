"use client";

import { KeyRound, Loader2, Send, Square } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Notice } from "@/components/ui/Notice";
import { PROVIDER_META } from "@/lib/ai/registry";
import {
  ANALYST_SYSTEM,
  SUGGESTED_QUESTIONS,
  analystUserMessage,
  buildSummary,
} from "@/lib/analytics/summary";
import type { Dataset } from "@/lib/data/normalize";
import { useAiRunner } from "@/features/ai/useAiRunner";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";
import { selectIsProviderReady, useSettingsStore } from "@/stores/settingsStore";

function Analyst({ ds }: { ds: Dataset }) {
  const { w } = useView();
  const promptShare = useSettingsStore((s) => s.promptShare);
  const ready = useSettingsStore(selectIsProviderReady);
  const keysLoaded = useSettingsStore((s) => s.keysLoaded);
  const active = useSettingsStore((s) => s.activeProvider);
  const model = useSettingsStore((s) => s.providers[s.activeProvider].model);
  const summary = useMemo(() => buildSummary(ds, w, promptShare), [ds, w, promptShare]);
  const { run, start, cancel } = useAiRunner();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const busy = run.status === "connecting" || run.status === "streaming";

  const ask = (q: string) => {
    if (!q.trim() || busy) return;
    setAsked(q);
    void start(ANALYST_SYSTEM, [{ role: "user", text: analystUserMessage(summary, q) }]);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <section className="panel space-y-4 p-5" aria-labelledby="ask-title">
        <h2 id="ask-title" className="text-xl">
          Ask about this window
        </h2>
        {keysLoaded && !ready ? (
          <div
            className="space-y-3 rounded-sm border border-dashed border-line/60 p-5 text-center"
            data-testid="analyst-empty"
          >
            <KeyRound aria-hidden className="mx-auto size-6 text-muted" />
            <p className="font-semibold">Add a key in Settings to ask the analyst.</p>
            <p className="text-sm text-muted">
              Bring your own Anthropic, OpenAI, Gemini or OpenRouter key, or run Ollama locally. The
              facts on the right work without any key.
            </p>
            <Link href="/settings" className="btn-accent">
              Open Settings
            </Link>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted">
              Using {PROVIDER_META[active].label} · <span className="font-mono">{model}</span>. The
              model only narrates the facts on the right; it does not compute numbers.
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested questions">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="chip hover:border-ink"
                  onClick={() => ask(q)}
                  disabled={busy}
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(question);
              }}
            >
              <label htmlFor="analyst-q" className="sr-only">
                Your question
              </label>
              <input
                id="analyst-q"
                className="input"
                placeholder="Ask a question about the numbers"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={500}
              />
              {busy ? (
                <button type="button" className="btn-outline shrink-0" onClick={cancel}>
                  <Square aria-hidden className="size-4" /> Stop
                </button>
              ) : (
                <button type="submit" className="btn-accent shrink-0" disabled={!question.trim()}>
                  <Send aria-hidden className="size-4" /> Ask
                </button>
              )}
            </form>
          </>
        )}
        {/* The streamed text is not a live region (it would re-announce every chunk); one
            status line says when the answer is ready or failed. */}
        <p role="status" className="sr-only" data-testid="analyst-status">
          {run.status === "done" ? "Answer ready." : busy ? "Writing the answer…" : ""}
        </p>
        <div aria-busy={busy} data-testid="analyst-answer">
          {asked && <p className="mb-2 font-mono text-xs text-muted">Q: {asked}</p>}
          {run.status === "connecting" && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 aria-hidden className="size-4 animate-spin" /> Connecting…
            </p>
          )}
          {run.text && (
            <div className="rounded-sm border border-line/35 bg-surface-2 p-4 text-[15px] leading-relaxed whitespace-pre-wrap">
              {run.text}
              {run.status === "streaming" && (
                <span aria-hidden className="ml-0.5 inline-block animate-blink">
                  ▍
                </span>
              )}
            </div>
          )}
          {run.status === "error" && run.error && (
            <Notice tone="danger" title={run.error.message} role="alert" className="mt-3">
              {run.error.hint}
            </Notice>
          )}
          {run.status === "done" && (
            <p className="mt-2 font-mono text-[11px] text-muted">
              AI narration of computed facts. Check it against the numbers.
            </p>
          )}
        </div>
      </section>
      <section className="panel p-5" aria-labelledby="facts-title">
        <h2 id="facts-title" className="text-xl">
          Facts the model sees
        </h2>
        <p className="mt-1 text-sm text-muted">
          Computed in your browser. This is the whole context sent with your question.
        </p>
        <pre
          tabIndex={0}
          role="region"
          aria-label="Data summary"
          className="mt-3 max-h-[560px] overflow-auto rounded-sm bg-surface-2 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap"
          data-testid="analyst-summary"
        >
          {summary}
        </pre>
      </section>
    </div>
  );
}

export function AnalystView() {
  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar />
      <DataGate>{(ds) => <Analyst ds={ds} />}</DataGate>
    </div>
  );
}
