"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";

import { compact } from "@/lib/analytics/format";
import { companyColor } from "@/lib/viz/palette";
import { cn } from "@/lib/utils/cn";

import type { LeaderRow } from "@/features/dashboard/derive";

/**
 * Decorative scrolling tape of the leaderboard (the same numbers are in the table). Moving
 * content that runs over 5 s gets a pause control (WCAG 2.2.2): the button, plus pause while
 * hovered or while focus is inside. Under reduced motion the tape is still and the button hides.
 */
export function Ticker({ rows }: { rows: readonly LeaderRow[] }) {
  const [paused, setPaused] = useState(false);
  if (rows.length === 0) return null;
  const items = [...rows, ...rows];
  return (
    <div
      className="ticker group relative flex items-stretch overflow-hidden border-y border-line/40 bg-surface"
      data-testid="ticker"
      data-paused={paused}
    >
      <button
        type="button"
        className="relative z-10 flex shrink-0 items-center gap-1.5 border-r border-line/40 bg-surface px-3 font-mono text-[11px] text-muted uppercase hover:text-ink motion-reduce:hidden"
        aria-pressed={paused}
        aria-label={paused ? "Play the leaderboard ticker" : "Pause the leaderboard ticker"}
        onClick={() => setPaused((p) => !p)}
        data-testid="ticker-toggle"
      >
        {paused ? (
          <Play aria-hidden className="size-3.5" />
        ) : (
          <Pause aria-hidden className="size-3.5" />
        )}
        <span className="hidden sm:inline">{paused ? "Play" : "Pause"}</span>
      </button>
      <div aria-hidden="true" className="min-w-0 flex-1 overflow-hidden py-2">
        <div
          className={cn(
            "ticker-tape flex w-max animate-ticker gap-8 pl-4 font-mono text-xs whitespace-nowrap",
            "group-focus-within:[animation-play-state:paused] group-hover:[animation-play-state:paused]",
            paused && "[animation-play-state:paused]",
          )}
        >
          {items.map((r, i) => (
            <span key={`${r.key}-${i}`} className="inline-flex items-center gap-2">
              <span
                className="inline-block size-2"
                style={{ backgroundColor: companyColor(r.companyId) }}
              />
              <span className="text-ink">{r.name}</span>
              <span className="num text-muted">{compact(r.tokens)}</span>
              {r.delta !== null && r.delta !== 0 && (
                <span className={cn("num", r.delta > 0 ? "text-ok" : "text-danger")}>
                  {r.delta > 0 ? "▲" : "▼"}
                  {Math.abs(r.delta)}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
