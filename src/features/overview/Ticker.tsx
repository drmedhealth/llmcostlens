"use client";

import { compact } from "@/lib/analytics/format";
import { companyColor } from "@/lib/viz/palette";

import type { LeaderRow } from "@/features/dashboard/derive";

/** Decorative scrolling tape of the leaderboard (the same numbers are in the table). */
export function Ticker({ rows }: { rows: readonly LeaderRow[] }) {
  if (rows.length === 0) return null;
  const items = [...rows, ...rows];
  return (
    <div
      aria-hidden="true"
      className="ticker relative overflow-hidden border-y border-line/40 bg-surface py-2"
    >
      <div className="flex w-max animate-ticker gap-8 font-mono text-xs whitespace-nowrap hover:[animation-play-state:paused]">
        {items.map((r, i) => (
          <span key={`${r.key}-${i}`} className="inline-flex items-center gap-2">
            <span
              className="inline-block size-2"
              style={{ backgroundColor: companyColor(r.companyId) }}
            />
            <span className="text-ink">{r.name}</span>
            <span className="text-muted">{compact(r.tokens)}</span>
            {r.delta !== null && r.delta !== 0 && (
              <span className={r.delta > 0 ? "text-ok" : "text-danger"}>
                {r.delta > 0 ? "▲" : "▼"}
                {Math.abs(r.delta)}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
