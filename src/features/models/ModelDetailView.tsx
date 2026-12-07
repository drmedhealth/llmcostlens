"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { LineChart, type Annotation } from "@/components/charts/LineChart";
import { Legend } from "@/components/charts/primitives";
import { CountUp } from "@/components/motion/Motion";
import { compact, longDate, pct, signedPct, usd } from "@/lib/analytics/format";
import { perMillion } from "@/lib/analytics/cost";
import type { DayWindow } from "@/lib/analytics/series";
import { openRouterModelUrl } from "@/lib/data/modelsCache";
import type { Dataset } from "@/lib/data/normalize";
import { companyColor } from "@/lib/viz/palette";

import { StatusBadge } from "@/features/lifecycle/StatusBadge";
import { useStatuses } from "@/features/lifecycle/useStatuses";

import { FIT_DAYS, HORIZON, modelDetail } from "./detail";

export const FORECAST_LABEL = "Naive trend extrapolation, not a prediction";

function Stat({ label, children, sub }: { label: string; children: ReactNode; sub?: string }) {
  return (
    <div className="panel p-3.5">
      <p className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</p>
      <p className="num mt-1 text-xl font-semibold text-ink">{children}</p>
      {sub && <p className="mt-0.5 font-mono text-[11px] text-muted">{sub}</p>}
    </div>
  );
}

export function ModelDetailView({ ds, index, w }: { ds: Dataset; index: number; w: DayWindow }) {
  const d = useMemo(() => modelDetail(ds, index, w), [ds, index, w]);
  const statuses = useStatuses(ds).byKey;
  if (!d) return null;
  const status = statuses.get(d.model.key);
  const { model } = d;
  const color = companyColor(model.companyId);
  const pad = d.forecast.map(() => null);
  const dates = [...d.dates, ...d.forecastDates];
  const launchIdx = d.life.launchDate ? d.dates.indexOf(d.life.launchDate) : -1;
  const peakIdx = d.life.peakDate ? d.dates.indexOf(d.life.peakDate) : -1;
  const annotations: Annotation[] = [];
  if (launchIdx >= 0)
    annotations.push({
      index: launchIdx,
      label: d.life.launchSource === "created" ? "Launch" : "First seen",
    });
  if (peakIdx >= 0 && peakIdx !== launchIdx)
    annotations.push({ index: peakIdx, label: "Peak (7-day avg)" });
  const allDates = [...d.dates, ...d.forecastDates];
  if (status?.retireDate) {
    const retireIdx = allDates.indexOf(status.retireDate);
    if (retireIdx >= 0)
      annotations.push({
        index: retireIdx,
        label: status.status === "sunsetting" ? "Retires" : "Retired",
      });
  }
  const lastObserved = d.values.length - 1;
  const forecastLine = [
    ...d.values.map((_, i) => (i === lastObserved ? (d.ma7[i] ?? d.values[i] ?? null) : null)),
    ...d.forecast.map((p) => p.mean),
  ];
  const series = [
    { key: "daily", label: "Daily tokens", color, values: [...d.values, ...pad], width: 1.25 },
    { key: "ma7", label: "7-day average", color: "rgb(var(--c-ink))", values: [...d.ma7, ...pad] },
    ...(d.forecast.length
      ? [
          {
            key: "trend",
            label: "Trend extrapolation",
            color: "rgb(var(--c-flare))",
            values: forecastLine,
            dashed: true,
          },
        ]
      : []),
  ];
  const band = d.forecast.length
    ? {
        label: "80% band",
        color: "rgb(var(--c-flare))",
        lower: [...d.values.map(() => null), ...d.forecast.map((p) => p.lower)],
        upper: [...d.values.map(() => null), ...d.forecast.map((p) => p.upper)],
      }
    : undefined;
  const table = {
    columns: [
      { key: "date", label: "Date" },
      { key: "tokens", label: "Tokens", numeric: true },
      { key: "ma7", label: "7-day avg", numeric: true },
      { key: "trend", label: "Trend (extrapolated)", numeric: true },
      { key: "lower", label: "80% lower", numeric: true },
      { key: "upper", label: "80% upper", numeric: true },
    ],
    rows: [
      ...d.dates.map((date, i) => ({
        date,
        tokens: d.values[i] ?? 0,
        ma7: d.ma7[i] != null ? Math.round(d.ma7[i] ?? 0) : null,
        trend: null,
        lower: null,
        upper: null,
      })),
      ...d.forecast.map((p, i) => ({
        date: d.forecastDates[i] ?? "",
        tokens: null,
        ma7: null,
        trend: Math.round(p.mean),
        lower: Math.round(p.lower),
        upper: Math.round(p.upper),
      })),
    ],
  };

  return (
    <div className="space-y-6" data-testid="model-detail">
      <div>
        <Link href="/models" className="btn-ghost -ml-2.5 btn-sm">
          <ArrowLeft aria-hidden className="size-3.5" /> All models
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span aria-hidden className="inline-block size-4" style={{ backgroundColor: color }} />
          <h2 className="text-2xl sm:text-3xl">{model.name}</h2>
          <StatusBadge status={status} className="text-[11.5px]" />
          <span className="chip">{model.company}</span>
          <span className="chip">{model.family}</span>
          {model.openWeight && <span className="chip">open weights</span>}
        </div>
        {status && status.status !== "stable" && (
          <p className="mt-2 text-sm text-muted" data-testid="status-reason">
            Lifecycle: {status.reason}.{" "}
            <Link href="/lifecycle" className="underline">
              All lifecycle events
            </Link>
          </p>
        )}
        <p className="mt-2 font-mono text-xs text-muted">
          {model.slugs.join(" · ")}
          {model.contextLength ? ` · ${compact(model.contextLength)} context` : ""} ·{" "}
          <a
            href={openRouterModelUrl(model.key)}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            View on OpenRouter<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Tokens in window" sub={`${d.dates.length} days`}>
          <CountUp value={d.windowTokens} format={compact} />
        </Stat>
        <Stat label="Share of all tokens">{pct(d.share, 2)}</Stat>
        <Stat label="WoW" sub="last 7 days vs 7 before">
          {signedPct(d.weekOverWeek)}
        </Stat>
        <Stat
          label="Trend / week"
          sub={
            d.fit
              ? `log-linear fit, last ${FIT_DAYS} days, R² ${d.fit.r2.toFixed(2)}`
              : "not enough data"
          }
        >
          {signedPct(d.weekly)}
        </Stat>
        <Stat
          label="Prompt / completion"
          sub={
            model.promptPrice == null
              ? "pricing unavailable"
              : "USD per million, live from OpenRouter"
          }
        >
          {usd(perMillion(model.promptPrice))} / {usd(perMillion(model.completionPrice))}
        </Stat>
        <Stat
          label="Lifecycle"
          sub={
            d.life.halfLifeDays != null
              ? `halved ${d.life.halfLifeDays} days after peak`
              : d.life.daysToPeak != null
                ? `${d.life.daysToPeak} days launch to peak`
                : undefined
          }
        >
          <span className="text-base">
            {d.life.peakDate ? `peak ${longDate(d.life.peakDate)}` : "–"}
          </span>
        </Stat>
      </div>
      <ChartPanel
        title={`${model.name}: daily tokens`}
        subtitle={`Daily tokens with a 7-day average. Dashed: ${FORECAST_LABEL.toLowerCase()} for ${HORIZON} days, with an 80% band.`}
        description={`Line chart of daily tokens for ${model.name}. ${
          d.doubling
            ? `On its recent trend usage doubles every ${Math.round(d.doubling)} days.`
            : "Recent trend is flat or falling."
        } The dashed segment is a naive trend extrapolation, not a prediction.`}
        table={table}
        notes={[
          `${FORECAST_LABEL}: ordinary least squares on log tokens over the last ${FIT_DAYS} days, 80% prediction band. It knows nothing about launches, price changes or outages.`,
          ...(d.life.censoredStart
            ? ["Traffic starts at the first day of the data, so the true launch may be earlier."]
            : []),
        ]}
        legend={
          <Legend
            items={series.map((s) => ({
              key: s.key,
              label: s.label,
              color: s.color,
              kind: "line" as const,
            }))}
          />
        }
        testId="model-chart"
      >
        <LineChart
          dates={dates}
          series={series}
          band={band}
          annotations={annotations}
          yFormat={compact}
          height={320}
        />
      </ChartPanel>
    </div>
  );
}
