"use client";

import type { ReactNode } from "react";

import { lockedCompact, lockedInteger, lockedUsd } from "@/components/motion/countFormat";
import { CountUp } from "@/components/motion/Motion";
import {
  compact,
  pct,
  shortDate,
  signedPct,
  usd,
  utcDayEasternStart,
} from "@/lib/analytics/format";
import type { Kpis } from "@/lib/analytics/insights";
import { hhiBand } from "@/lib/analytics/stats";
import { cn } from "@/lib/utils/cn";

function Delta({
  value,
  label,
  onAccent,
}: {
  value: number | null;
  label: string;
  /** On the lime tile, green/red text fails contrast: use the tile's ink instead. */
  onAccent?: boolean;
}) {
  const muted = onAccent ? "text-accent-ink/80" : "text-muted";
  if (value == null) return <span className={muted}>{label} –</span>;
  const up = value >= 0;
  return (
    <span className={onAccent ? "text-accent-ink" : up ? "text-ok" : "text-danger"}>
      <span aria-hidden>{up ? "▲" : "▼"}</span> {signedPct(value)}{" "}
      <span className={muted}>{label}</span>
    </span>
  );
}

function Tile({
  label,
  children,
  sub,
  accent,
}: {
  label: string;
  children: ReactNode;
  sub?: ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col gap-1 border-line/40 p-4",
        accent && "bg-accent text-accent-ink",
      )}
    >
      <dt
        className={cn(
          "font-mono text-[11px] tracking-wider uppercase",
          accent ? "text-accent-ink/80" : "text-muted",
        )}
      >
        {label}
      </dt>
      <dd className="num font-display text-2xl font-semibold [overflow-wrap:anywhere] sm:text-[1.7rem]">
        {children}
      </dd>
      {sub && <dd className="truncate font-mono text-[11px]">{sub}</dd>}
    </div>
  );
}

/** Headline numbers for the selected window. Each animates in and is read as its final value. */
export function KpiStrip({ kpis, pricing }: { kpis: Kpis; pricing: boolean }) {
  const day = kpis.windowDays === 1;
  return (
    <dl
      className="panel grid grid-cols-2 divide-line/40 p-0 sm:grid-cols-3 lg:grid-cols-6 [&>div]:border-r [&>div]:border-b"
      data-testid="kpi-strip"
    >
      <Tile
        label={day ? "Tokens · latest day" : `Tokens · ${kpis.windowDays}d`}
        accent
        sub={
          day ? (
            <Delta value={kpis.dayOverDay} label="DoD" onAccent />
          ) : (
            <span>{kpis.windowDays} days in window</span>
          )
        }
      >
        <CountUp
          value={kpis.windowTokens}
          format={compact}
          tweenFormat={lockedCompact(kpis.windowTokens)}
        />
      </Tile>
      {day ? (
        // One day selected: show which day it is in Eastern time instead of repeating the total.
        <Tile label="Day (UTC midnight to midnight)" sub={utcDayEasternStart(kpis.latestDate)}>
          {kpis.latestDate ? shortDate(kpis.latestDate) : "–"}
        </Tile>
      ) : (
        <Tile label="Latest day" sub={<Delta value={kpis.dayOverDay} label="DoD" />}>
          <CountUp
            value={kpis.latestTokens}
            format={compact}
            tweenFormat={lockedCompact(kpis.latestTokens)}
          />
        </Tile>
      )}
      <Tile label="7-day total" sub={<Delta value={kpis.monthOverMonth} label="MoM (30d)" />}>
        <span
          className={kpis.weekOverWeek != null && kpis.weekOverWeek < 0 ? "text-danger" : undefined}
        >
          {kpis.weekOverWeek == null ? "–" : signedPct(kpis.weekOverWeek)}
        </span>
        <span className="ml-1 font-mono text-xs text-muted">WoW</span>
      </Tile>
      <Tile
        label="Top model"
        sub={kpis.topModel ? `${pct(kpis.topModel.share)} of tokens` : undefined}
      >
        <span className="text-lg sm:text-xl">{kpis.topModel?.model.name ?? "–"}</span>
      </Tile>
      <Tile label="Concentration (HHI)" sub={hhiBand(kpis.hhi)}>
        <CountUp value={kpis.hhi} format={lockedInteger} />
      </Tile>
      <Tile
        label="Est. spend at list"
        sub={pricing ? `${pct(kpis.pricedShare, 0)} of tokens priced` : "pricing unavailable"}
      >
        {pricing ? (
          <CountUp value={kpis.estSpend} format={usd} tweenFormat={lockedUsd(kpis.estSpend)} />
        ) : (
          "–"
        )}
      </Tile>
    </dl>
  );
}
