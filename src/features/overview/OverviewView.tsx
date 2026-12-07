"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { ShareStackChart } from "@/components/charts/ShareStackChart";
import { Legend } from "@/components/charts/primitives";
import { compact, longDate, pct } from "@/lib/analytics/format";
import { computeKpis, insights } from "@/lib/analytics/insights";
import { dailyShares, lastDays, sliceValues } from "@/lib/analytics/series";
import { SCOPE_NOTE, TOKENIZER_CAVEAT } from "@/lib/config/site";
import { companyColor } from "@/lib/viz/palette";
import type { Dataset } from "@/lib/data/normalize";
import { DataStatusBadge } from "@/features/data/DataStatusBadge";
import { DataGate } from "@/features/dashboard/DataGate";
import { provisionalNote } from "@/features/data/provisional";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { leaderboard, slottedCompanies } from "@/features/dashboard/derive";
import { useView } from "@/features/dashboard/useView";
import { matchesCompany, useViewStore } from "@/features/dashboard/viewStore";
import { useStatuses } from "@/features/lifecycle/useStatuses";
import { buildGrid } from "@/features/three/grid";
import { TokenSkyline } from "@/features/three/TokenSkyline";
import { useDataStore } from "@/stores/dataStore";
import { useSettingsStore } from "@/stores/settingsStore";

import { InsightsPanel } from "./InsightsPanel";
import { KpiStrip } from "./KpiStrip";
import { Leaderboard } from "./Leaderboard";
import { Ticker } from "./Ticker";
import { TodaySoFar } from "./TodaySoFar";

function Hero({ ds }: { ds: Dataset | null }) {
  const grid = useMemo(() => (ds ? buildGrid(ds, lastDays(ds, 30), 16) : null), [ds]);
  return (
    <section className="relative overflow-hidden border-b border-line/40">
      <div aria-hidden className="grid-layer absolute inset-0 text-grid" />
      <div className="container-page relative grid items-center gap-6 py-10 lg:grid-cols-[1.05fr_1fr] lg:py-14">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">Token observatory</span>
            <DataStatusBadge />
          </div>
          <h1 className="mt-4 text-4xl leading-[1.05] text-balance sm:text-5xl">
            Where the AI world&rsquo;s{" "}
            <span className="bg-accent px-1.5 text-accent-ink">tokens</span> go.
          </h1>
          <p className="section-sub text-base">
            Daily token usage on OpenRouter by company and model, with estimated spend at list
            price, market concentration and honest trend statistics. Runs entirely in your browser.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/models" className="btn-accent">
              Explore models <ArrowRight aria-hidden className="size-4" />
            </Link>
            <Link href="/methodology" className="btn-outline">
              How it&rsquo;s measured
            </Link>
          </div>
          <p className="mt-5 max-w-xl font-mono text-[11px] text-muted">{SCOPE_NOTE}</p>
        </div>
        <div className="panel relative h-[300px] p-0 sm:h-[380px]">
          {grid && <TokenSkyline grid={grid} />}
          <p className="pointer-events-none absolute right-3 bottom-2 font-mono text-[10px] text-muted">
            Top 16 models · last 30 days · log height
          </p>
        </div>
      </div>
    </section>
  );
}

function Dashboard({ ds }: { ds: Dataset }) {
  const { w, tw } = useView();
  const promptShare = useSettingsStore((s) => s.promptShare);
  const pricing = useDataStore((s) => s.modelsStatus);
  const kpis = useMemo(() => computeKpis(ds, w, promptShare), [ds, w, promptShare]);
  const company = useViewStore((s) => s.company);
  const statuses = useStatuses(ds).byKey;
  const board = useMemo(
    () =>
      leaderboard(ds, w, company === "all" ? 15 : 400)
        .filter((r) => matchesCompany(company, r.companyId))
        .slice(0, 15),
    [ds, w, company],
  );
  const notes = useMemo(() => insights(ds), [ds]);
  const companies = useMemo(() => slottedCompanies(ds), [ds]);
  const dates = useMemo(() => ds.dates.slice(tw.start, tw.end + 1), [ds, tw]);
  const stack = useMemo(() => {
    const shares = dailyShares(companies, ds.totals);
    return companies.map((c, i) => ({
      key: c.key,
      label: c.label,
      color: companyColor(c.companyId),
      values: sliceValues(shares[i] ?? [], tw),
    }));
  }, [companies, ds, tw]);

  const shareTable = {
    columns: [
      { key: "date", label: "Date" },
      ...stack.map((s) => ({ key: s.key, label: s.label, numeric: true })),
    ],
    rows: dates.map((date, d) => ({
      date,
      ...Object.fromEntries(stack.map((s) => [s.key, pct(s.values[d] ?? 0, 2)])),
    })),
  };
  const boardTable = {
    columns: [
      { key: "rank", label: "Rank", numeric: true },
      { key: "delta", label: "Rank change" },
      { key: "name", label: "Model" },
      { key: "company", label: "Company" },
      { key: "tokens", label: "Tokens", numeric: true },
      { key: "share", label: "Share", numeric: true },
    ],
    rows: board.map((r) => ({
      rank: r.rank,
      delta: r.delta === null ? "new" : r.delta > 0 ? `+${r.delta}` : String(r.delta),
      name: r.name,
      company: r.company,
      tokens: r.tokens,
      share: pct(r.share, 2),
    })),
  };
  const last = stack.map((s) => ({ s, v: s.values[s.values.length - 1] ?? 0 }));

  return (
    <div className="space-y-6">
      <p
        role="note"
        data-testid="scope-callout"
        className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-xs border border-line/40 bg-surface px-4 py-3 text-sm text-ink"
      >
        <strong className="font-semibold">
          Usage through OpenRouter and Vercel AI Gateway, not each company&apos;s total.
        </strong>
        <span className="text-muted">
          Most ChatGPT, Claude and Gemini traffic goes direct to OpenAI, Anthropic and Google, so
          those models look smaller here than they are overall.
        </span>
        <Link href="/disclosures" className="font-semibold text-cyan underline underline-offset-2">
          Company-reported totals
        </Link>
      </p>
      <TodaySoFar ds={ds} />
      <div>
        <KpiStrip kpis={kpis} pricing={pricing === "ready"} />
        {ds.provisional && (
          <p className="mt-2 font-mono text-[11px] text-muted" data-testid="provisional-note">
            {provisionalNote(ds)}
          </p>
        )}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <ChartPanel
          title="Share of tokens by company"
          subtitle={`Daily share of all OpenRouter tokens, ${longDate(dates[0])} to ${longDate(dates[dates.length - 1])}. Drag the strip below to zoom.`}
          description={`Stacked area of each company's daily share of tokens. On the latest day: ${last
            .map(({ s, v }) => `${s.label} ${pct(v)}`)
            .join(", ")}.`}
          table={shareTable}
          notes={[
            TOKENIZER_CAVEAT,
            "Other companies includes OpenRouter's aggregated 'other' row (models outside the daily top 50).",
          ]}
          legend={
            <Legend items={stack.map((s) => ({ key: s.key, label: s.label, color: s.color }))} />
          }
          testId="share-chart"
        >
          <ShareStackChart dates={dates} series={stack} />
        </ChartPanel>
        <section className="panel p-4 sm:p-5" aria-labelledby="insights-title">
          <h2 id="insights-title" className="text-lg sm:text-xl">
            What changed this week
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            Last 7 days vs the 7 before, computed in your browser.
          </p>
          <InsightsPanel items={notes} />
        </section>
      </div>
      <ChartPanel
        title="Model leaderboard"
        subtitle={`Top 15 by tokens in the window${company === "all" ? "" : " for the selected company"}. Δ = rank change vs the previous ${w.end === w.start ? "day" : `${w.end - w.start + 1} days`}. Badges mark New, Rising, Sunsetting, Retired and Below-top-50 models.`}
        description={`Table of the top models. Leader: ${board[0]?.name ?? "none"} with ${compact(board[0]?.tokens ?? 0)} tokens.`}
        table={boardTable}
        notes={[TOKENIZER_CAVEAT]}
        testId="leaderboard-panel"
      >
        <Leaderboard rows={board} statuses={statuses} />
      </ChartPanel>
      <Ticker rows={board} />
    </div>
  );
}

export function OverviewView() {
  const { ds } = useView();
  return (
    <>
      <Hero ds={ds} />
      <div className="container-page space-y-6 py-8">
        <FilterBar />
        <DataGate>{(data) => <Dashboard ds={data} />}</DataGate>
      </div>
    </>
  );
}
