"use client";

import { Building2, Crown, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";

import { Stagger, StaggerItem } from "@/components/motion/Motion";
import type { Insight, InsightKind } from "@/lib/analytics/insights";

const ICONS: Record<InsightKind, typeof Crown> = {
  leader: Crown,
  "mover-up": TrendingUp,
  "mover-down": TrendingDown,
  entrant: Sparkles,
  company: Building2,
};
const TONE: Record<InsightKind, string> = {
  leader: "text-accent-text",
  "mover-up": "text-ok",
  "mover-down": "text-danger",
  entrant: "text-cyan",
  company: "text-flare",
};

/** "What changed this week", computed from the data (no AI). */
export function InsightsPanel({ items }: { items: readonly Insight[] }) {
  if (items.length === 0)
    return <p className="text-sm text-muted">Not enough history for week-on-week insights yet.</p>;
  return (
    <Stagger className="space-y-2.5">
      {items.map((it) => {
        const Icon = ICONS[it.kind];
        return (
          <StaggerItem
            key={it.id}
            className="flex gap-3 border-b border-line/25 pb-2.5 last:border-0"
          >
            <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${TONE[it.kind]}`} />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-ink">
                {it.modelKey ? (
                  <Link
                    className="hover:underline"
                    href={`/models?m=${encodeURIComponent(it.modelKey)}`}
                  >
                    {it.title}
                  </Link>
                ) : (
                  it.title
                )}
              </p>
              <p className="text-muted">{it.detail}</p>
            </div>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}
