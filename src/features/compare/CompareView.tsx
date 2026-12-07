"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { BumpChart } from "@/components/charts/BumpChart";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { IntervalChart } from "@/components/charts/IntervalChart";
import { LineChart, type Annotation } from "@/components/charts/LineChart";
import { Notice } from "@/components/ui/Notice";
import {
  BOOTSTRAP_RESAMPLES,
  GROWTH_DAYS,
  MAX_COMPARE,
  MIN_COMPARE,
  MIN_DAYS_IN_TOP,
  MIN_HISTORY_DAYS,
  compareEntries,
  indexedGrowth,
  parseModelParam,
  verdict,
} from "@/lib/analytics/compare";
import { perMillion } from "@/lib/analytics/cost";
import { cappedSignedPct, compact, pct, usd } from "@/lib/analytics/format";
import {
  groupSeries,
  observedMovingAverage,
  rankGroups,
  smoothedRanks,
  type DayWindow,
} from "@/lib/analytics/series";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import type { Dataset } from "@/lib/data/normalize";
import { companyColor } from "@/lib/viz/palette";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { PricingStatus } from "@/features/dashboard/PricingStatus";
import { useView } from "@/features/dashboard/useView";
import { withViewQuery } from "@/features/dashboard/urlState";
import { matchesCompany, useViewStore } from "@/features/dashboard/viewStore";
import { StatusBadge } from "@/features/lifecycle/StatusBadge";
import { useStatuses } from "@/features/lifecycle/useStatuses";
import { findModel } from "@/features/models/detail";
import { useSettingsStore } from "@/stores/settingsStore";

/** Dash patterns separate two models of the same company (colour follows the company). */
const DASHES = [undefined, "7 4", "2 3", "10 3 2 3"] as const;

interface Pick {
  key: string;
  index: number;
  name: string;
  color: string;
  dash: string | undefined;
}

function picksFor(ds: Dataset, keys: readonly string[]): Pick[] {
  const seen = new Map<string, number>();
  const out: Pick[] = [];
  for (const key of keys) {
    const index = findModel(ds, key);
    const model = ds.models[index];
    if (index < 0 || !model || model.isOther || out.some((p) => p.index === index)) continue;
    const n = seen.get(model.companyId) ?? 0;
    seen.set(model.companyId, n + 1);
    out.push({
      key: model.key,
      index,
      name: model.name,
      color: companyColor(model.companyId),
      dash: DASHES[n % DASHES.length],
    });
  }
  return out.slice(0, MAX_COMPARE);
}

function PickLegend({ picks }: { picks: readonly Pick[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink" aria-label="Legend">
      {picks.map((p) => (
        <li key={p.key} className="inline-flex items-center gap-1.5">
          <svg width="22" height="8" aria-hidden>
            <line
              x1="1"
              x2="21"
              y1="4"
              y2="4"
              stroke={p.color}
              strokeWidth={2.5}
              strokeDasharray={p.dash}
            />
          </svg>
          {p.name}
        </li>
      ))}
    </ul>
  );
}

function Picker({
  ds,
  w,
  keys,
  onChange,
}: {
  ds: Dataset;
  w: DayWindow;
  keys: string[];
  onChange: (keys: string[]) => void;
}) {
  const company = useViewStore((s) => s.company);
  const options = useMemo(
    () =>
      rankGroups(groupSeries(ds, "model"), w)
        .filter(
          (g) => !g.members[0]?.isOther && g.total > 0 && matchesCompany(company, g.companyId),
        )
        .slice(0, 80),
    [ds, w, company],
  );
  const [choice, setChoice] = useState("");
  const picks = picksFor(ds, keys);
  const full = picks.length >= MAX_COMPARE;
  return (
    <div className="panel flex flex-wrap items-center gap-2 p-3" data-testid="compare-picker">
      <span className="font-mono text-[11px] tracking-wider text-muted uppercase">Comparing</span>
      {picks.map((p) => (
        <span key={p.key} className="chip inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block size-2.5"
            style={{ backgroundColor: p.color }}
          />
          {p.name}
          <button
            type="button"
            className="-mr-1 rounded-xs p-0.5 hover:bg-surface-2"
            aria-label={`Remove ${p.name}`}
            onClick={() => onChange(picks.filter((x) => x.key !== p.key).map((x) => x.key))}
          >
            <X aria-hidden className="size-3" />
          </button>
        </span>
      ))}
      <label className="sr-only" htmlFor="compare-add">
        Add a model
      </label>
      <select
        id="compare-add"
        className="input w-60 py-1 text-sm"
        value={choice}
        disabled={full}
        onChange={(e) => setChoice(e.target.value)}
      >
        <option value="">{full ? `Up to ${MAX_COMPARE} models` : "Add a model…"}</option>
        {options
          .filter((g) => !picks.some((p) => p.key === g.key))
          .map((g) => (
            <option key={g.key} value={g.key}>
              {g.label} ({g.company})
            </option>
          ))}
      </select>
      <button
        type="button"
        className="btn-outline btn-sm"
        disabled={!choice || full}
        onClick={() => {
          onChange([...picks.map((p) => p.key), choice]);
          setChoice("");
        }}
      >
        <Plus aria-hidden className="size-3.5" /> Add
      </button>
    </div>
  );
}

function Comparison({
  ds,
  w,
  keys,
  onChange,
}: {
  ds: Dataset;
  w: DayWindow;
  keys: string[];
  onChange: (k: string[]) => void;
}) {
  const picks = useMemo(() => picksFor(ds, keys), [ds, keys]);
  const statuses = useStatuses(ds).byKey;
  const [markers, setMarkers] = useState(true);
  const entries = useMemo(
    () =>
      compareEntries(
        ds,
        picks.map((p) => p.index),
        w,
      ),
    [ds, picks, w],
  );
  const promptShare = useSettingsStore((s) => s.promptShare);
  const lines = useMemo(() => verdict(entries, promptShare), [entries, promptShare]);
  const dates = useMemo(() => ds.dates.slice(w.start, w.end + 1), [ds, w]);

  const indexed = useMemo(
    () => picks.map((p) => indexedGrowth(ds.series[p.index] ?? [])),
    [ds, picks],
  );
  const maxLen = Math.max(0, ...indexed.map((v) => v.length));
  const indexedSeries = picks.map((p, i) => ({
    key: p.key,
    label: p.name,
    color: p.color,
    dashed: false,
    values: Array.from({ length: maxLen }, (_, d) => indexed[i]?.[d] ?? null),
  }));

  // Days outside the top 50 are unknown, not zero: averages use observed days and leave gaps.
  const shareSeries = picks.map((p) => {
    const share = (ds.series[p.index] ?? []).map((v, d) =>
      v > 0 && (ds.totals[d] ?? 0) > 0 ? v / (ds.totals[d] ?? 1) : null,
    );
    return {
      key: p.key,
      label: p.name,
      color: p.color,
      values: observedMovingAverage(share, 7).slice(w.start, w.end + 1),
    };
  });
  const maSeries = picks.map((p) => ({
    key: p.key,
    label: p.name,
    color: p.color,
    values: observedMovingAverage(ds.series[p.index] ?? [], 7).slice(w.start, w.end + 1),
  }));
  const annotations: Annotation[] = markers
    ? picks.flatMap((p) => {
        const st = statuses.get(p.key);
        const out: Annotation[] = [];
        const li = st?.firstSeen ? dates.indexOf(st.firstSeen) : -1;
        if (li > 0) out.push({ index: li, label: `+ ${p.name}` });
        const ri = st?.status === "retired" && st.retireDate ? dates.indexOf(st.retireDate) : -1;
        if (ri >= 0) out.push({ index: ri, label: `− ${p.name}`, kind: "retire" });
        return out;
      })
    : [];

  const bump = useMemo(() => {
    const models = groupSeries(ds, "model").filter((g) => !g.members[0]?.isOther);
    const { indices, ranks } = smoothedRanks(
      models,
      w,
      Math.max(1, Math.round((w.end - w.start + 1) / 14)),
    );
    const series = picks.map((p) => ({
      key: p.key,
      label: p.name,
      color: p.color,
      ranks: ranks.get(p.key) ?? [],
    }));
    let worst = 5;
    for (const s of series)
      for (const r of s.ranks) if (r !== undefined) worst = Math.max(worst, r);
    return {
      dates: indices.map((i) => ds.dates[i] ?? ""),
      series,
      maxRank: Math.min(50, worst + 1),
    };
  }, [ds, picks, w]);

  const intervals = entries.flatMap((e) => {
    const p = picks.find((x) => x.key === e.key);
    return e.growth && p
      ? [
          {
            key: e.key,
            label: e.name,
            color: p.color,
            estimate: e.growth.weekly,
            lower: e.growth.lower,
            upper: e.growth.upper,
          },
        ]
      : [];
  });
  const growthNote = `Weekly growth = exp(mean of daily week-over-week log ratios over the last ${GROWTH_DAYS} days, using days in the top 50 on both ends) − 1. Band: 90% moving-block bootstrap (blocks of 7 days, ${BOOTSTRAP_RESAMPLES.toLocaleString("en-US")} resamples, seeded per model, so it is identical on every load). Shown only after ${MIN_HISTORY_DAYS} days of history with ${MIN_DAYS_IN_TOP} of the last ${GROWTH_DAYS} days in the top 50; otherwise "too new to estimate".`;
  const tooNew = entries.filter((e) => !e.growth);

  if (picks.length < MIN_COMPARE) {
    return (
      <div className="space-y-4">
        <Picker ds={ds} w={w} keys={keys} onChange={onChange} />
        <Notice tone="info" title="Pick two to four models">
          Add at least two models to compare. The selection is saved in the link (<code>?m=</code>).
        </Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Picker ds={ds} w={w} keys={keys} onChange={onChange} />
      <section
        className="panel p-4 sm:p-5"
        aria-labelledby="verdict-h"
        data-testid="compare-verdict"
      >
        <h2 id="verdict-h" className="text-lg sm:text-xl">
          Verdict
        </h2>
        <p className="mt-1 text-sm text-muted">
          Written by code from the numbers below, not by an AI.
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {picks.map((p) => (
            <span key={p.key} className="inline-flex items-center gap-1.5 text-sm">
              <Link className="hover:underline" href={`/models?m=${encodeURIComponent(p.key)}`}>
                {p.name}
              </Link>
              <StatusBadge status={statuses.get(p.key)} />
            </span>
          ))}
        </div>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="Indexed growth (launch week = 100)"
          subtitle="7-day average divided by the first full week after each model's first day in the data. Log scale; x is days since then."
          description={`Indexed growth of ${picks.map((p) => p.name).join(", ")} since launch.`}
          table={{
            columns: [
              { key: "day", label: "Day", numeric: true },
              ...picks.map((p) => ({ key: p.key, label: p.name, numeric: true })),
            ],
            rows: Array.from({ length: maxLen }, (_, d) => ({
              day: d,
              ...Object.fromEntries(
                picks.map((p, i) => [
                  p.key,
                  indexed[i]?.[d] != null ? Math.round(indexed[i]?.[d] ?? 0) : null,
                ]),
              ),
            })),
          }}
          notes={[
            "A model already present on the first day of the data is indexed to that week, not to its true launch.",
          ]}
          legend={<PickLegend picks={picks} />}
          testId="compare-indexed"
        >
          <LineChart
            dates={Array.from({ length: maxLen }, (_, d) => String(d))}
            xLabel={(d) => `Day ${d}`}
            series={indexedSeries.map((s, i) => ({ ...s, dashed: Boolean(picks[i]?.dash) }))}
            log
            yFormat={(v) => compact(v)}
          />
        </ChartPanel>
        <ChartPanel
          title="Share of all tokens"
          subtitle="7-day average of each model's daily share of all OpenRouter tokens, over the days it was in the top 50 (gaps: outside the top 50)."
          description="Share of total tokens over time for the selected models."
          table={{
            columns: [
              { key: "date", label: "Date" },
              ...picks.map((p) => ({ key: p.key, label: p.name, numeric: true })),
            ],
            rows: dates.map((date, d) => ({
              date,
              ...Object.fromEntries(
                shareSeries.map((s) => [s.key, s.values[d] == null ? null : pct(s.values[d], 2)]),
              ),
            })),
          }}
          notes={[TOKENIZER_CAVEAT]}
          legend={<PickLegend picks={picks} />}
          actions={
            <button
              type="button"
              className="btn-outline btn-sm"
              aria-pressed={markers}
              onClick={() => setMarkers((v) => !v)}
            >
              Launch/retire markers
            </button>
          }
          testId="compare-share"
        >
          <LineChart
            dates={dates}
            series={shareSeries.map((s, i) => ({ ...s, dashed: Boolean(picks[i]?.dash) }))}
            annotations={annotations}
            yFormat={(v) => pct(v, 1)}
          />
        </ChartPanel>
        <ChartPanel
          title="Rank trajectories"
          subtitle="Rank among all models, on a 7-day average, sampled across the window."
          description={`Rank over time of ${picks.map((p) => p.name).join(", ")}.`}
          table={{
            columns: [
              { key: "model", label: "Model" },
              ...bump.dates.map((d, i) => ({ key: `d${i}`, label: d, numeric: true })),
            ],
            rows: bump.series.map((s) => ({
              model: s.label,
              ...Object.fromEntries(bump.dates.map((_, i) => [`d${i}`, s.ranks[i] ?? null])),
            })),
          }}
          testId="compare-ranks"
        >
          <BumpChart dates={bump.dates} series={bump.series} maxRank={bump.maxRank} />
        </ChartPanel>
        <ChartPanel
          title="7-day average tokens"
          subtitle="Trailing 7-day mean of daily tokens over the days in the top 50 (gaps: outside the top 50)."
          description="Seven-day average of daily tokens for each selected model."
          table={{
            columns: [
              { key: "date", label: "Date" },
              ...picks.map((p) => ({ key: p.key, label: p.name, numeric: true })),
            ],
            rows: dates.map((date, d) => ({
              date,
              ...Object.fromEntries(
                maSeries.map((s) => [
                  s.key,
                  s.values[d] != null ? Math.round(s.values[d] ?? 0) : null,
                ]),
              ),
            })),
          }}
          notes={[TOKENIZER_CAVEAT]}
          legend={<PickLegend picks={picks} />}
          testId="compare-ma"
        >
          <LineChart
            dates={dates}
            series={maSeries.map((s, i) => ({ ...s, dashed: Boolean(picks[i]?.dash) }))}
            annotations={annotations}
            yFormat={compact}
          />
        </ChartPanel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="Weekly growth with a 90% bootstrap band"
          subtitle="Dot = estimate, whiskers = 90% band. A band that crosses zero means the direction is uncertain."
          description={`Weekly growth estimates: ${entries.map((e) => `${e.name} ${e.growth ? cappedSignedPct(e.growth.weekly) : "too new to estimate"}`).join(", ")}.`}
          table={{
            columns: [
              { key: "model", label: "Model" },
              { key: "weekly", label: "Weekly growth", numeric: true },
              { key: "lower", label: "90% lower", numeric: true },
              { key: "upper", label: "90% upper", numeric: true },
              { key: "n", label: "Days used", numeric: true },
            ],
            rows: entries.map((e) => ({
              model: e.name,
              weekly: e.growth ? cappedSignedPct(e.growth.weekly) : "too new to estimate",
              lower: e.growth ? cappedSignedPct(e.growth.lower) : null,
              upper: e.growth ? cappedSignedPct(e.growth.upper) : null,
              n: e.growth?.n ?? null,
            })),
          }}
          notes={[
            growthNote,
            ...tooNew.map((e) => `${e.name}: ${e.growthNote ?? "too new to estimate"}.`),
          ]}
          testId="compare-growth"
        >
          {intervals.length > 0 ? (
            <IntervalChart data={intervals} format={(v) => cappedSignedPct(v, 9.99, 0)} />
          ) : (
            <p className="text-sm text-muted">Too new to estimate for every selected model.</p>
          )}
        </ChartPanel>
        <ChartPanel
          title="List prices (live)"
          subtitle="Looked up from OpenRouter's public models API in your browser; not stored."
          description="Prompt and completion list prices of the selected models."
          table={{
            columns: [
              { key: "model", label: "Model" },
              { key: "rank", label: "Rank in window", numeric: true },
              { key: "tokens", label: "Tokens in window", numeric: true },
              { key: "prompt", label: "Prompt $/M", numeric: true },
              { key: "completion", label: "Completion $/M", numeric: true },
            ],
            rows: entries.map((e) => ({
              model: e.name,
              rank: e.rank,
              tokens: e.windowTokens,
              prompt: perMillion(e.promptPrice),
              completion: perMillion(e.completionPrice),
            })),
          }}
          testId="compare-prices"
        >
          <PricingStatus />
          {/* Five numeric columns don't fit a 320px phone: scroll the table, not the page. */}
          <div
            className="mt-2 overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="List prices table"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col" className="n">
                    Rank
                  </th>
                  <th scope="col" className="n">
                    Tokens
                  </th>
                  <th scope="col" className="n">
                    $/M in
                  </th>
                  <th scope="col" className="n">
                    $/M out
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.key}>
                    <td>{e.name}</td>
                    <td className="n">{e.rank ?? "–"}</td>
                    <td className="n">{compact(e.windowTokens)}</td>
                    <td className="n">{usd(perMillion(e.promptPrice))}</td>
                    <td className="n">{usd(perMillion(e.completionPrice))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartPanel>
      </div>
    </div>
  );
}

export function CompareView() {
  const params = useSearchParams();
  // Growth, indexed curves and bootstrap intervals need time: always at least 30 days.
  const { tw: w } = useView();
  // The URL is the single source of truth: Next.js keeps useSearchParams in step with
  // history.replaceState, so writing the URL re-renders with the new selection.
  const keys = parseModelParam(params.get("m"));

  const update = useCallback((next: string[]) => {
    const list = next.slice(0, MAX_COMPARE);
    const settings = useSettingsStore.getState();
    const search = withViewQuery(window.location.search, {
      window: settings.windowChoice,
      merge: settings.mergeVariants,
      company: useViewStore.getState().company,
      models: list,
    });
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${search}${window.location.hash}`,
    );
  }, []);

  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar />
      <DataGate>
        {(ds) => {
          // Default: the top three models of the window, written to the URL on first change.
          const effective =
            keys.length > 0
              ? keys
              : rankGroups(groupSeries(ds, "model"), w)
                  .filter((g) => !g.members[0]?.isOther)
                  .slice(0, 3)
                  .map((g) => g.key);
          return <Comparison ds={ds} w={w} keys={effective} onChange={update} />;
        }}
      </DataGate>
    </div>
  );
}
