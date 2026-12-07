"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { LifecycleTimeline } from "@/components/charts/LifecycleTimeline";
import { LineChart } from "@/components/charts/LineChart";
import { Legend } from "@/components/charts/primitives";
import { compact, longDate } from "@/lib/analytics/format";
import {
  STATUS_LABELS,
  STATUS_ORDER,
  STATUS_RULES,
  type ModelStatus,
} from "@/lib/analytics/lifecycle";
import { sliceValues, type DayWindow } from "@/lib/analytics/series";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import type { Dataset } from "@/lib/data/normalize";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";
import { matchesCompany, useViewStore } from "@/features/dashboard/viewStore";
import { useDataStore } from "@/stores/dataStore";
import { provisionalPieces, provisionalPoint, provisionalNote } from "@/features/data/provisional";

import { lifecycleAnnotations, lifecycleFeeds, timelineLanes } from "./derive";
import { StatusBadge } from "./StatusBadge";
import { useStatuses } from "./useStatuses";

function Feed({
  title,
  empty,
  items,
  ds,
  testId,
  note,
}: {
  title: string;
  empty: string;
  items: readonly ModelStatus[];
  ds: Dataset;
  testId: string;
  note?: string;
}) {
  return (
    <section className="panel p-4" aria-labelledby={`${testId}-h`} data-testid={testId}>
      <h2 id={`${testId}-h`} className="text-lg">
        {title} <span className="font-mono text-sm text-muted">({items.length})</span>
      </h2>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 max-h-[340px] space-y-2 overflow-auto pr-1">
          {items.slice(0, 40).map((s) => {
            const m = ds.models[s.index];
            return (
              <li key={s.key} className="border-b border-line/25 pb-2 text-sm last:border-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={s} />
                  <Link
                    href={`/models?m=${encodeURIComponent(s.key)}`}
                    className="font-medium hover:underline"
                  >
                    {m?.name ?? s.key}
                  </Link>
                  <span className="text-muted">{m?.company}</span>
                </div>
                <p className="mt-0.5 text-muted">{s.reason}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Lifecycle({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const company = useViewStore((s) => s.company);
  const catalogue = useDataStore((s) => s.modelsStatus);
  const { list, byKey } = useStatuses(ds);
  const feeds = useMemo(() => lifecycleFeeds(ds, list, company), [ds, list, company]);
  const lanes = useMemo(() => timelineLanes(ds, byKey, w, company), [ds, byKey, w, company]);
  const [showEvents, setShowEvents] = useState(true);
  const dates = useMemo(() => ds.dates.slice(w.start, w.end + 1), [ds, w]);
  const trend = useMemo(() => {
    const values = ds.dates.map((_, d) =>
      ds.models.reduce(
        (t, m, i) =>
          t + (!m.isOther && matchesCompany(company, m.companyId) ? (ds.series[i]?.[d] ?? 0) : 0),
        0,
      ),
    );
    return sliceValues(values, w);
  }, [ds, w, company]);
  const events = useMemo(
    () => (showEvents ? lifecycleAnnotations(ds, list, w, company) : []),
    [ds, list, w, company, showEvents],
  );
  // Today's partial day: drawn dashed after the last complete day, never part of a statistic.
  const today = provisionalPoint(ds, w, (p) =>
    ds.models.reduce(
      (t, m, i) =>
        t + (!m.isOther && matchesCompany(company, m.companyId) ? (p.series[i] ?? 0) : 0),
      0,
    ),
  );
  const pieces = today
    ? provisionalPieces(dates.length, trend[trend.length - 1] ?? null, today, "rgb(var(--c-ink))")
    : null;
  const chartDates = today ? [...dates, today.date] : dates;
  const annotations = pieces ? [...events, pieces.annotation] : events;
  const counts = STATUS_ORDER.map((st) => ({
    st,
    n: list.filter(
      (s) => s.status === st && matchesCompany(company, ds.models[s.index]?.companyId ?? ""),
    ).length,
  })).filter(({ st, n }) => st !== "unknown" || n > 0);
  const from = ds.dates[w.start] ?? "";
  const to = ds.dates[ds.dates.length - 1] ?? "";
  const timelineTable = {
    columns: [
      { key: "company", label: "Company" },
      { key: "model", label: "Model" },
      { key: "status", label: "Status" },
      { key: "launch", label: "Launch" },
      { key: "peak", label: "Peak (7-day avg)" },
      { key: "sunset", label: "Announced retirement" },
      { key: "retired", label: "Retired" },
    ],
    rows: lanes.flatMap((l) =>
      l.items.map((it) => ({
        company: l.company,
        model: it.label,
        status: it.status,
        launch: it.censored ? `${it.launch} (before the data)` : it.launch,
        peak: it.peak,
        sunset: it.sunset,
        retired: it.retired,
      })),
    ),
  };
  return (
    <div className="space-y-6">
      <ul
        className="flex flex-wrap gap-3"
        aria-label="Models by lifecycle status"
        data-testid="status-counts"
      >
        {counts.map(({ st, n }) => (
          <li key={st} className="panel flex items-center gap-2 px-3 py-2">
            <StatusBadge
              status={{
                key: st,
                index: 0,
                status: st,
                reason: STATUS_LABELS[st],
                growth: null,
                growthZ: null,
                rankNow: null,
                rankBefore: null,
                firstSeen: null,
                lastSeen: null,
                retireDate: null,
                launchDate: null,
              }}
            />
            <span className="num text-lg font-semibold">{n}</span>
          </li>
        ))}
      </ul>
      {catalogue !== "ready" && (
        <p className="font-mono text-xs text-muted" role="status">
          {catalogue === "loading"
            ? "Loading OpenRouter's live catalogue: launch dates, sunsets and catalogue retirements appear when it arrives."
            : "OpenRouter's live catalogue is unavailable, so statuses use the rankings only: no launch dates, sunsets or retirements, and models outside the top 50 show “Status unknown”."}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Feed
          ds={ds}
          title="Arrivals"
          items={feeds.arrivals}
          testId="feed-arrivals"
          empty={`No model launched or first seen in the last ${STATUS_RULES.newDays} days.`}
        />
        <Feed
          ds={ds}
          title="Rising"
          items={feeds.rising}
          testId="feed-rising"
          empty="No model is a growth outlier this week."
        />
        <Feed
          ds={ds}
          title="Upcoming sunsets"
          items={feeds.sunsets}
          testId="feed-sunsets"
          empty="No retirement dates announced in the live catalogue."
        />
        <Feed
          ds={ds}
          title="Retirements"
          items={feeds.retirements}
          testId="feed-retirements"
          empty="No model has left the catalogue or passed its expiration date."
        />
        <Feed
          ds={ds}
          title="Below the top 50"
          items={feeds.belowTop}
          testId="feed-below-top"
          empty={`No catalogued model has been outside the daily top 50 for ${STATUS_RULES.belowTopDays}+ days.`}
          note="Still offered by OpenRouter, but under the daily top-50 cut-off, so its usage is not visible in the rankings. A limit of the data source, not a retirement."
        />
      </div>
      <ChartPanel
        title="Model lifecycles by company"
        subtitle={`Top models per company by tokens in the window, ${longDate(from)} to ${longDate(to)}. Circle = launch, triangle = peak, hollow diamond = announced retirement, cross = retired.`}
        description={`Swimlane timeline of ${timelineTable.rows.length} models across ${lanes.length} companies, marking launch, peak, sunset and retirement.`}
        table={timelineTable}
        notes={[
          "Launch is the catalogue date when known, else the first day in the daily top 50. A bar that starts at the left edge launched before the window.",
        ]}
        legend={
          <Legend
            items={lanes.map((l) => ({ key: l.companyId, label: l.company, color: l.color }))}
          />
        }
        testId="lifecycle-timeline"
      >
        <LifecycleTimeline lanes={lanes} from={from} to={to} />
      </ChartPanel>
      <ChartPanel
        title="Daily tokens with launches and retirements"
        subtitle={`Identified tokens per day${company === "all" ? "" : " for the selected company"}. Markers: filled square = a model's first day in the top 50, hollow square = retirement${today ? "; the dashed end is today so far (provisional)" : ""}.`}
        description={`Line chart of daily tokens with ${annotations.length} launch and retirement markers.`}
        table={{
          columns: [
            { key: "date", label: "Date" },
            { key: "tokens", label: "Tokens", numeric: true },
            { key: "events", label: "Events" },
          ],
          rows: [
            ...dates.map((date, i) => ({
              date,
              tokens: trend[i] ?? 0,
              events: annotations
                .filter((a) => a.index === i)
                .map((a) => a.label)
                .join("; "),
            })),
            ...(today
              ? [
                  {
                    date: `${today.date} (provisional)`,
                    tokens: today.value,
                    events: "day in progress",
                  },
                ]
              : []),
          ],
        }}
        notes={[TOKENIZER_CAVEAT, ...(today ? [provisionalNote(ds) ?? ""] : [])]}
        actions={
          <button
            type="button"
            className="btn-outline btn-sm"
            aria-pressed={showEvents}
            onClick={() => setShowEvents((v) => !v)}
          >
            Launch/retire markers
          </button>
        }
        testId="lifecycle-trend"
      >
        <LineChart
          dates={chartDates}
          series={[
            { key: "tokens", label: "Tokens per day", color: "rgb(var(--c-ink))", values: trend },
            ...(pieces ? [pieces.series] : []),
          ]}
          annotations={annotations}
          yFormat={compact}
        />
      </ChartPanel>
    </div>
  );
}

export function LifecycleView() {
  // Timelines need time: at least 30 days.
  const { tw: w } = useView();
  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar />
      <DataGate>{(ds) => <Lifecycle ds={ds} w={w} />}</DataGate>
    </div>
  );
}
