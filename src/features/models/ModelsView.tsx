"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { BarRace, type RaceItem } from "@/components/charts/BarRace";
import { BumpChart } from "@/components/charts/BumpChart";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { fmtDay, parseDay } from "@/components/charts/primitives";
import { compact, pct, signedPct, usd } from "@/lib/analytics/format";
import { perMillion } from "@/lib/analytics/cost";
import { groupSeries, rankGroups, smoothedRanks, type DayWindow } from "@/lib/analytics/series";
import { periodChange } from "@/lib/analytics/stats";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import type { Dataset } from "@/lib/data/normalize";
import { companyColor } from "@/lib/viz/palette";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";
import { matchesCompany, useViewStore } from "@/features/dashboard/viewStore";
import { StatusBadge } from "@/features/lifecycle/StatusBadge";
import { useStatuses } from "@/features/lifecycle/useStatuses";
import { STATUS_LABELS } from "@/lib/analytics/lifecycle";

import { findModel } from "./detail";
import { ModelDetailView } from "./ModelDetailView";

function ModelTable({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const [query, setQuery] = useState("");
  const company = useViewStore((s) => s.company);
  const statuses = useStatuses(ds).byKey;
  const ranked = useMemo(
    () =>
      rankGroups(groupSeries(ds, "model"), w).filter((g) => !g.members[0]?.isOther && g.total > 0),
    [ds, w],
  );
  const q = query.trim().toLowerCase();
  const rows = ranked
    .map((g, i) => ({ g, rank: i + 1 }))
    .filter(
      ({ g }) =>
        matchesCompany(company, g.companyId) &&
        (!q || `${g.label} ${g.key} ${g.company}`.toLowerCase().includes(q)),
    );
  const shown = rows.slice(0, 120);
  const table = {
    columns: [
      { key: "rank", label: "Rank", numeric: true },
      { key: "model", label: "Model" },
      { key: "status", label: "Status" },
      { key: "slug", label: "Slug" },
      { key: "company", label: "Company" },
      { key: "family", label: "Family" },
      { key: "tokens", label: "Tokens", numeric: true },
      { key: "share", label: "Share", numeric: true },
      { key: "wow", label: "WoW", numeric: true },
      { key: "prompt", label: "Prompt $/M", numeric: true },
      { key: "completion", label: "Completion $/M", numeric: true },
    ],
    rows: rows.map(({ g, rank }) => {
      const m = g.members[0];
      return {
        rank,
        model: g.label,
        status: (() => {
          const st = statuses.get(g.key);
          return st ? `${STATUS_LABELS[st.status]} (${st.reason})` : "";
        })(),
        slug: g.key,
        company: g.company,
        family: m?.family ?? "",
        tokens: g.total,
        share: pct(g.share, 2),
        wow: signedPct(periodChange(g.values, 7, w.end)),
        prompt: perMillion(m?.promptPrice ?? null),
        completion: perMillion(m?.completionPrice ?? null),
      };
    }),
  };
  return (
    <ChartPanel
      title="All models"
      subtitle={`${rows.length} models with traffic in the window. Select a model for its trend, lifecycle and forecast band.`}
      description="Sortable table of models by tokens in the selected window, with share, week-on-week change and list prices."
      table={table}
      notes={[TOKENIZER_CAVEAT]}
      testId="models-table"
      actions={
        <>
          <label className="sr-only" htmlFor="model-search">
            Search models
          </label>
          <input
            id="model-search"
            className="input w-44 py-1 text-sm"
            placeholder="Search models"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </>
      }
    >
      <div className="max-h-[560px] overflow-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col" className="n">
                #
              </th>
              <th scope="col">Model</th>
              <th scope="col">Status</th>
              <th scope="col" className="max-sm:hidden">
                Company
              </th>
              <th scope="col" className="max-sm:hidden">
                Family
              </th>
              <th scope="col" className="n">
                Tokens
              </th>
              <th scope="col" className="n">
                Share
              </th>
              <th scope="col" className="n">
                WoW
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
            {shown.map(({ g, rank }) => {
              const m = g.members[0];
              const wow = periodChange(g.values, 7, w.end);
              return (
                <tr key={g.key}>
                  <td className="n">{rank}</td>
                  <td>
                    <Link
                      href={`/models?m=${encodeURIComponent(g.key)}`}
                      className="font-medium hover:underline"
                    >
                      {g.label}
                    </Link>
                  </td>
                  <td>
                    <StatusBadge status={statuses.get(g.key)} />
                  </td>
                  <td className="max-sm:hidden">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className="inline-block size-2.5"
                        style={{ backgroundColor: companyColor(g.companyId) }}
                      />
                      {g.company}
                    </span>
                  </td>
                  <td className="text-muted max-sm:hidden">{m?.family}</td>
                  <td className="n">{compact(g.total)}</td>
                  <td className="n">{pct(g.share, 2)}</td>
                  <td className={`n ${wow == null ? "" : wow >= 0 ? "text-ok" : "text-danger"}`}>
                    {signedPct(wow)}
                  </td>
                  <td className="n">{usd(perMillion(m?.promptPrice ?? null))}</td>
                  <td className="n">{usd(perMillion(m?.completionPrice ?? null))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length > shown.length && (
          <p className="p-3 text-xs text-muted">
            Showing 120 of {rows.length}. Use search or the table view for the rest.
          </p>
        )}
      </div>
    </ChartPanel>
  );
}

function RankCharts({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const models = useMemo(
    () => groupSeries(ds, "model").filter((g) => !g.members[0]?.isOther),
    [ds],
  );
  const bump = useMemo(() => {
    const top = rankGroups(models, w).slice(0, 15);
    const { indices, ranks } = smoothedRanks(
      models,
      w,
      Math.max(1, Math.round((w.end - w.start + 1) / 14)),
    );
    return {
      dates: indices.map((i) => ds.dates[i] ?? ""),
      series: top.map((g) => ({
        key: g.key,
        label: g.label,
        color: companyColor(g.companyId),
        ranks: ranks.get(g.key) ?? [],
      })),
    };
  }, [ds, models, w]);
  const raceDates = useMemo(() => ds.dates.slice(w.start, w.end + 1), [ds, w]);
  // Prefix sums make each frame's trailing 7-day total O(1) per model.
  const prefix = useMemo(
    () =>
      models.map((g) => {
        const out = [0];
        for (const v of g.values) out.push((out[out.length - 1] ?? 0) + v);
        return out;
      }),
    [models],
  );
  const frame = useCallback(
    (i: number): RaceItem[] => {
      const end = w.start + i;
      const start = Math.max(0, end - 6);
      return models.map((g, k) => ({
        key: g.key,
        label: g.label,
        value: (prefix[k]?.[end + 1] ?? 0) - (prefix[k]?.[start] ?? 0),
        color: companyColor(g.companyId),
      }));
    },
    [models, prefix, w],
  );
  const bumpTable = {
    columns: [
      { key: "model", label: "Model" },
      ...bump.dates.map((d, i) => ({ key: `d${i}`, label: d, numeric: true })),
    ],
    rows: bump.series.map((s) => ({
      model: s.label,
      ...Object.fromEntries(bump.dates.map((_, i) => [`d${i}`, s.ranks[i] ?? null])),
    })),
  };
  const lastFrame = frame(raceDates.length - 1)
    .slice()
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <ChartPanel
        title="Rank over time"
        subtitle="Top 15 models now, ranked on a 7-day average so weekday noise does not reshuffle the lines."
        description={`Bump chart of model ranks. Current top three: ${bump.series
          .slice(0, 3)
          .map((s) => s.label)
          .join(", ")}.`}
        table={bumpTable}
        notes={[TOKENIZER_CAVEAT]}
        testId="bump-chart"
      >
        <BumpChart dates={bump.dates} series={bump.series} />
      </ChartPanel>
      <ChartPanel
        title="Bar race"
        subtitle="Trailing 7-day tokens per model. Press play, or scrub the timeline."
        description={`Animated ranking of models by trailing 7-day tokens. On ${fmtDay(parseDay(raceDates[raceDates.length - 1] ?? ""))} the leader is ${lastFrame[0]?.label ?? "none"}.`}
        table={{
          columns: [
            { key: "model", label: "Model" },
            { key: "tokens", label: "Tokens, trailing 7 days", numeric: true },
          ],
          rows: lastFrame.map((r) => ({ model: r.label, tokens: r.value })),
        }}
        notes={[TOKENIZER_CAVEAT]}
        testId="bar-race"
      >
        <BarRace dates={raceDates} frame={frame} format={compact} />
      </ChartPanel>
    </div>
  );
}

export function ModelsView() {
  const params = useSearchParams();
  const key = params.get("m");
  const { w } = useView();
  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar />
      <DataGate>
        {(ds) => {
          if (key) {
            const index = findModel(ds, key);
            if (index >= 0) return <ModelDetailView ds={ds} index={index} w={w} />;
            return (
              <p className="panel p-5 text-sm" role="status">
                No model matches <code className="font-mono">{key}</code> in this data.{" "}
                <Link href="/models" className="underline">
                  Back to all models
                </Link>
                .
              </p>
            );
          }
          return (
            <>
              <RankCharts ds={ds} w={w} />
              <ModelTable ds={ds} w={w} />
            </>
          );
        }}
      </DataGate>
    </div>
  );
}
