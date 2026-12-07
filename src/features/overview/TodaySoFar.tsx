"use client";

import { CompanyBadge } from "@/components/ui/CompanyBadge";
import { compact, easternTime, pct, utcDayEasternStart } from "@/lib/analytics/format";
import type { Dataset } from "@/lib/data/normalize";
import { useDataStore } from "@/stores/dataStore";

/**
 * Live mode only: the UTC day in progress. It is never part of any statistic (they read complete
 * days only); this panel just reports the partial totals, clearly marked as in progress.
 */
export function TodaySoFar({ ds }: { ds: Dataset }) {
  const lastAt = useDataStore((s) => s.live.lastAt);
  const p = ds.provisional;
  if (!p) return null;
  const top = ds.models
    .map((m, i) => ({ m, tokens: p.series[i] ?? 0 }))
    .filter((r) => !r.m.isOther && r.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 5);
  return (
    <section
      aria-labelledby="today-title"
      className="panel border-dashed p-4 sm:p-5"
      data-testid="today-so-far"
    >
      <p className="font-mono text-[11px] tracking-wider text-muted uppercase">
        Live · day in progress · not in any statistic
      </p>
      <h2 id="today-title" className="mt-1 flex flex-wrap items-baseline gap-x-3 text-xl">
        Today so far
        <span className="num font-display text-2xl">{compact(p.total)}</span>
        <span className="font-mono text-xs text-muted">tokens</span>
      </h2>
      <p className="mt-1 font-mono text-[11px] text-muted">
        UTC day {p.date}, {utcDayEasternStart(p.date)}
        {lastAt ? ` · updated ${easternTime(lastAt)}` : ""}
      </p>
      {top.length > 0 && (
        <ol className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {top.map(({ m, tokens }, i) => (
            <li key={m.key} className="flex min-w-0 items-center gap-2 text-sm">
              <span className="w-4 font-mono text-xs text-muted">{i + 1}</span>
              <CompanyBadge companyId={m.companyId} size={16} />
              <span className="min-w-0 flex-1 truncate">{m.name}</span>
              <span className="font-mono text-xs">
                {compact(tokens)} · {pct(tokens / (p.total || 1))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
