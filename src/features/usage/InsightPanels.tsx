"use client";

import { useMemo, useState } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { HBarChart } from "@/components/charts/HBarChart";
import { LineChart } from "@/components/charts/LineChart";
import { WaterfallChart } from "@/components/charts/WaterfallChart";
import { CompanyBadge } from "@/components/ui/CompanyBadge";
import { Notice } from "@/components/ui/Notice";
import { Segmented } from "@/components/ui/Segmented";
import { compact, longDate, pct, signedPct, usd } from "@/lib/analytics/format";
import type { Breakdown, UsageSummary } from "@/lib/usage/analyze";
import type { UsageRecord } from "@/lib/usage/csv";
import { budgetStatus, findAnomalies, forecast } from "@/lib/usage/forecast";
import {
  cacheAnalysis,
  periodChange,
  reconcile,
  requestPercentiles,
  spikeDriver,
  unitEconomics,
} from "@/lib/usage/insights";
import { useUsageBudget } from "@/stores/usageBudgetStore";

export const USAGE_CITE = [
  "Your file is analysed in this browser only and never uploaded. Prices: OpenRouter's public model list, looked up live. Estimates, not invoices.",
];
const PALETTE = [
  "rgb(var(--c-cyan))",
  "rgb(var(--c-flare))",
  "rgb(var(--c-ok))",
  "rgb(var(--c-warn))",
  "rgb(var(--c-accent))",
  "rgb(var(--c-danger))",
];
const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const perReq = (v: number | null) => (v == null ? "–" : v < 0.01 ? `$${v.toFixed(4)}` : usd(v));
const Label = ({ children }: { children: React.ReactNode }) => (
  <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">{children}</dt>
);

/* ------------------------------------------------------------------ forecast and budget */

export function ForecastPanel({ summary }: { summary: UsageSummary }) {
  const budget = useUsageBudget((s) => s.budget);
  const setBudget = useUsageBudget((s) => s.setBudget);
  const [draft, setDraft] = useState(budget == null ? "" : String(budget));
  const f = useMemo(
    () => forecast(summary.days.map((d) => ({ date: d.date, value: d.cost }))),
    [summary.days],
  );
  if (!f || !summary.hasCost) return null;
  const status = budget ? budgetStatus(f, budget) : null;

  // Cumulative month chart: actual up to the last day, then the projection with its band.
  const [y, m] = f.month.split("-").map(Number);
  const start = Date.UTC(y ?? 1970, (m ?? 1) - 1, 1);
  const monthDays = new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).getUTCDate();
  const dates = Array.from({ length: monthDays }, (_, i) => isoDay(start + i * DAY));
  const byDate = new Map(summary.days.map((d) => [d.date, d.cost]));
  const last = summary.last ?? "";
  let run = 0;
  const actual = dates.map((d) => {
    if (d > last) return null;
    run += byDate.get(d) ?? 0;
    return run;
  });
  const proj = new Map(f.projection.map((p, i) => [p.date, i + 1]));
  let pRun = f.monthToDate;
  const projected: (number | null)[] = [];
  const lower: (number | null)[] = [];
  const upper: (number | null)[] = [];
  for (const d of dates) {
    const k = proj.get(d);
    if (d === last) {
      projected.push(f.monthToDate);
      lower.push(f.monthToDate);
      upper.push(f.monthToDate);
    } else if (k != null) {
      pRun += f.projection[k - 1]?.value ?? 0;
      const band = 1.28 * f.sigma * Math.sqrt(k);
      projected.push(pRun);
      lower.push(Math.max(f.monthToDate, pRun - band));
      upper.push(pRun + band);
    } else {
      projected.push(null);
      lower.push(null);
      upper.push(null);
    }
  }
  const series = [
    { key: "actual", label: "Spent", color: "rgb(var(--c-cyan))", values: actual },
    {
      key: "projected",
      label: "Projected",
      color: "rgb(var(--c-flare))",
      values: projected,
      dashed: true,
    },
    ...(budget
      ? [
          {
            key: "budget",
            label: "Budget",
            color: "rgb(var(--c-danger))",
            values: dates.map(() => budget),
            dashed: true,
            width: 1,
          },
        ]
      : []),
  ];
  const tone =
    status?.state === "over"
      ? "text-danger"
      : status?.state === "at-risk"
        ? "text-warn"
        : "text-ok";

  return (
    <section aria-labelledby="forecast-title" className="panel p-5" data-testid="usage-forecast">
      <h2 id="forecast-title" className="text-xl">
        Forecast and budget
      </h2>
      <p className="mt-1 text-sm text-muted">
        Month-to-date spend plus a projection from your recent daily level, weekday pattern and
        trend, with an 80% range.{" "}
        {f.rough ? "Under 7 days of data: treat it as a rough guide." : ""}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xs border border-line/40 p-3">
          <Label>{longDate(`${f.month}-01`).replace(/^1 /, "")} so far</Label>
          <dd className="num font-display text-xl font-semibold">{usd(f.monthToDate)}</dd>
        </div>
        <div className="rounded-xs border border-line/40 p-3">
          <Label>Projected month end</Label>
          <dd className="num font-display text-xl font-semibold" data-testid="forecast-month-end">
            {usd(f.monthEnd)}
          </dd>
          <dd className="font-mono text-[11px] text-muted">
            {usd(f.monthEndLow)} – {usd(f.monthEndHigh)}
          </dd>
        </div>
        <div className="rounded-xs border border-line/40 p-3">
          <Label>Next 30 days</Label>
          <dd className="num font-display text-xl font-semibold">{usd(f.next30)}</dd>
          <dd className="font-mono text-[11px] text-muted">
            {usd(f.next30Low)} – {usd(f.next30High)}
          </dd>
        </div>
        <div className="rounded-xs border border-line/40 p-3">
          <Label>Trend</Label>
          <dd className="num font-display text-xl font-semibold">
            {f.dailyBase > 0 ? signedPct((f.slope * 30) / f.dailyBase, 0) : "–"}
          </dd>
          <dd className="font-mono text-[11px] text-muted">per 30 days, daily level</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
            Monthly budget (USD)
          </span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            className="input w-40 py-1.5 text-sm"
            placeholder="e.g. 500"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setBudget(e.target.value === "" ? null : Number(e.target.value));
            }}
          />
        </label>
        {status && (
          <p className="text-sm" role="status" data-testid="budget-status">
            <strong className={tone}>
              {status.state === "over"
                ? `Projected ${pct(status.projectedShare - 1, 0)} over budget`
                : status.state === "at-risk"
                  ? `Close to budget (${pct(status.projectedShare, 0)} projected)`
                  : `On track (${pct(status.projectedShare, 0)} of budget projected)`}
            </strong>
            {status.crossDate && <> · crosses it around {longDate(status.crossDate)}</>}
            {status.used >= 1 && (
              <> · already over budget this month ({usd(status.monthToDate)} spent)</>
            )}
            {status.used < 1 && status.dailyAllowance != null && (
              <> · stay under {usd(status.dailyAllowance)}/day to land on budget</>
            )}
          </p>
        )}
        {!status && (
          <p className="text-sm text-muted">
            Add a budget to see when you would cross it. Only this number is remembered in this
            browser.
          </p>
        )}
      </div>

      {f.daysLeft > 0 && (
        <div className="mt-4">
          <LineChart
            dates={dates}
            series={series}
            band={{
              label: "80% range",
              color: "rgb(var(--c-flare))",
              lower,
              upper,
            }}
            yFormat={usd}
            height={240}
          />
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ daily spend and spikes */

export function DailyPanel({
  summary,
  records,
}: {
  summary: UsageSummary;
  records: readonly UsageRecord[];
}) {
  const measure = summary.hasCost ? "cost" : "tokens";
  const fmt = summary.hasCost ? usd : compact;
  const daily = summary.days.map((d) => ({ date: d.date, value: d[measure] }));
  const anomalies = useMemo(() => findAnomalies(daily), [daily]);
  // Fill gaps so the chart's x axis is continuous.
  const dates: string[] = [];
  const values: number[] = [];
  if (summary.first && summary.last) {
    const byDate = new Map(daily.map((d) => [d.date, d.value]));
    for (
      let t = Date.parse(`${summary.first}T00:00:00Z`);
      t <= Date.parse(`${summary.last}T00:00:00Z`);
      t += DAY
    ) {
      const d = isoDay(t);
      dates.push(d);
      values.push(byDate.get(d) ?? 0);
    }
  }
  const nameOf = new Map(summary.models.map((m) => [m.raw, m.name]));
  const drivers = anomalies.map((a) => {
    const model = spikeDriver(records, a.date, measure);
    const key =
      summary.groups.length > 1 ? spikeDriver(records, a.date, measure, (r) => r.group) : null;
    return {
      ...a,
      model: model ? { ...model, name: nameOf.get(model.name) ?? model.name } : null,
      key,
    };
  });
  const excess = anomalies.reduce((t, a) => t + (a.value - a.expected), 0);
  const total = daily.reduce((t, d) => t + d.value, 0);

  if (dates.length < 2)
    return (
      <Notice tone="info" title="No daily breakdown" role="note">
        Add a date column (or export grouped by day) to see spend over time, spikes and a forecast.
      </Notice>
    );
  return (
    <ChartPanel
      title={summary.hasCost ? "Spend per day" : "Tokens per day"}
      subtitle={
        anomalies.length
          ? `${anomalies.length} unusual ${anomalies.length === 1 ? "day" : "days"} flagged`
          : "No unusual days"
      }
      description={`Line chart of daily ${measure} from ${summary.first} to ${summary.last}, with ${anomalies.length} unusual days marked.`}
      table={{
        columns: [
          { key: "date", label: "Date" },
          { key: "v", label: summary.hasCost ? "Spend" : "Tokens", numeric: true },
          { key: "flag", label: "Unusual" },
        ],
        rows: dates.map((d, i) => ({
          date: d,
          v: fmt(values[i] ?? 0),
          flag: anomalies.some((a) => a.date === d) ? "yes" : "",
        })),
      }}
      citations={USAGE_CITE}
      testId="usage-by-day"
    >
      <LineChart
        dates={dates}
        series={[
          {
            key: "total",
            label: summary.hasCost ? "Spend" : "Tokens",
            color: "rgb(var(--c-cyan))",
            values,
          },
        ]}
        points={anomalies.map((a) => ({
          index: dates.indexOf(a.date),
          value: a.value,
          label: `${a.ratio === Number.POSITIVE_INFINITY ? "new" : `${a.ratio.toFixed(1)}×`}`,
          direction: "up" as const,
        }))}
        yFormat={fmt}
        height={260}
      />
      {drivers.length > 0 && (
        <div className="mt-3 text-sm" data-testid="usage-anomalies">
          <p className="font-semibold">
            Unusual days{summary.hasCost && total > 0 ? ` (${pct(excess / total)} of spend)` : ""}
          </p>
          <ul className="mt-1 space-y-1">
            {drivers.map((a) => (
              <li key={a.date}>
                <span className="font-mono text-xs">{longDate(a.date)}</span>: {fmt(a.value)}, about{" "}
                {a.ratio === Number.POSITIVE_INFINITY ? "new" : `${a.ratio.toFixed(1)}×`} the usual{" "}
                {fmt(a.expected)}
                {a.model && (
                  <>
                    , driven by <strong>{a.model.name}</strong> ({fmt(a.model.value)} against a
                    usual {fmt(a.model.usual)})
                  </>
                )}
                {a.key && (
                  <>
                    {" "}
                    on key <strong>{a.key.name}</strong>
                  </>
                )}
                . Check for a loop, retry storm or a leaked key.
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartPanel>
  );
}

/* ------------------------------------------------------------------ by key / app / provider */

export function BreakdownPanel({
  title,
  rows,
  summary,
  testId,
}: {
  title: string;
  rows: readonly Breakdown[];
  summary: UsageSummary;
  testId: string;
}) {
  if (rows.length < 1) return null;
  const measure = summary.hasCost ? "cost" : "tokens";
  const fmt = summary.hasCost ? usd : compact;
  const total = rows.reduce((t, r) => t + r[measure], 0) || 1;
  return (
    <ChartPanel
      title={title}
      description={`Bar chart of ${measure} by ${title.toLowerCase()}. Largest: ${rows[0]?.name ?? "none"}.`}
      table={{
        columns: [
          { key: "name", label: "Name" },
          { key: "v", label: summary.hasCost ? "Spend" : "Tokens", numeric: true },
          { key: "share", label: "Share", numeric: true },
          { key: "req", label: "Requests", numeric: true },
          { key: "per", label: "Per request", numeric: true },
        ],
        rows: rows.map((r) => ({
          name: r.name,
          v: fmt(r[measure]),
          share: pct(r[measure] / total),
          req: r.requests ? compact(r.requests) : "–",
          per: r.requests && summary.hasCost ? perReq(r.cost / r.requests) : "–",
        })),
      }}
      citations={USAGE_CITE}
      testId={testId}
    >
      <HBarChart
        data={rows.slice(0, 10).map((r, i) => ({
          key: r.name,
          label: r.name,
          value: r[measure],
          color: PALETTE[i % PALETTE.length] ?? "rgb(var(--c-cyan))",
          detail: pct(r[measure] / total),
        }))}
        format={fmt}
        labelWidth={140}
      />
    </ChartPanel>
  );
}

/* ------------------------------------------------------------------ what changed */

export function ChangePanel({
  summary,
  records,
}: {
  summary: UsageSummary;
  records: readonly UsageRecord[];
}) {
  const c = useMemo(() => periodChange(records, summary), [records, summary]);
  if (!c) return null;
  const delta = c.current.cost - c.previous.cost;
  const steps = c.hasTokens
    ? [
        {
          key: "volume",
          label: "Volume",
          delta: c.volume,
          color: "rgb(var(--c-cyan))",
          detail: "more or fewer tokens at the old average price",
        },
        {
          key: "mix",
          label: "Model mix",
          delta: c.mix,
          color: "rgb(var(--c-flare))",
          detail: "tokens moving between cheaper and dearer models",
        },
        {
          key: "rate",
          label: "Price per token",
          delta: c.rate,
          color: "rgb(var(--c-warn))",
          detail: "the same models costing more or less per token",
        },
      ]
    : c.movers.map((m, i) => ({
        key: m.name,
        label: m.name,
        delta: m.delta,
        color: PALETTE[i % PALETTE.length] ?? "rgb(var(--c-cyan))",
      }));
  return (
    <ChartPanel
      title={`What changed: last ${c.window} days vs the ${c.window} before`}
      subtitle={`${longDate(c.previous.from)} – ${longDate(c.previous.to)}: ${usd(c.previous.cost)} → ${longDate(c.current.from)} – ${longDate(c.current.to)}: ${usd(c.current.cost)} (${delta >= 0 ? "+" : ""}${usd(delta)}${c.previous.cost > 0 ? `, ${signedPct(delta / c.previous.cost, 0)}` : ""})`}
      description={`Waterfall from ${usd(c.previous.cost)} to ${usd(c.current.cost)}, split into ${c.hasTokens ? "volume, model mix and price per token" : "the models that moved most"}.`}
      table={{
        columns: [
          { key: "label", label: "Driver" },
          { key: "delta", label: "Change", numeric: true },
        ],
        rows: [
          ...steps.map((s) => ({ label: s.label, delta: usd(s.delta) })),
          ...c.movers.map((m) => ({
            label: `${m.name} (${usd(m.previous)} → ${usd(m.current)})`,
            delta: usd(m.delta),
          })),
        ],
      }}
      citations={USAGE_CITE}
      testId="usage-change"
    >
      <WaterfallChart
        start={c.previous.cost}
        steps={steps}
        format={usd}
        startLabel={`Previous ${c.window} days`}
        endLabel={`Last ${c.window} days`}
        labelWidth={150}
      />
      {c.hasTokens && c.movers.length > 0 && (
        <p className="mt-3 text-sm text-muted">
          Biggest movers:{" "}
          {c.movers
            .slice(0, 3)
            .map((m) => `${m.name} ${m.delta >= 0 ? "+" : ""}${usd(m.delta)}`)
            .join(", ")}
          .
        </p>
      )}
    </ChartPanel>
  );
}

/* ------------------------------------------------------------------ caching */

const TARGETS = [
  { value: "0.3", label: "30%" },
  { value: "0.5", label: "50%" },
  { value: "0.7", label: "70%" },
] as const;

export function CachePanel({ summary }: { summary: UsageSummary }) {
  const [target, setTarget] = useState<"0.3" | "0.5" | "0.7">("0.5");
  const c = useMemo(() => cacheAnalysis(summary, Number(target)), [summary, target]);
  if (!summary.hasSplit || c.rows.length === 0) return null;
  return (
    <section aria-labelledby="cache-title" className="panel p-5" data-testid="usage-cache">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="cache-title" className="text-xl">
            Prompt caching
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Cached input is billed at a fraction of the normal input price (about 10% on most
            Anthropic, OpenAI, Google and DeepSeek models). Savings use OpenRouter&apos;s cache
            prices where listed, otherwise the provider&apos;s usual discount (marked ≈).
          </p>
        </div>
        <Segmented
          label="Target cache hit rate"
          options={TARGETS}
          value={target}
          onChange={setTarget}
          size="sm"
        />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-xs border border-line/40 p-3">
          <Label>Cache hit rate</Label>
          <dd className="num font-display text-xl font-semibold">
            {c.hitRate == null ? "Not in file" : pct(c.hitRate)}
          </dd>
          <dd className="font-mono text-[11px] text-muted">of input tokens read from cache</dd>
        </div>
        <div className="rounded-xs border border-line/40 p-3">
          <Label>Saved by caching</Label>
          <dd className="num font-display text-xl font-semibold">
            {c.hitRate == null ? "–" : `${usd(c.realized)}/mo`}
          </dd>
          <dd className="font-mono text-[11px] text-muted">read discount minus write premium</dd>
        </div>
        <div className="rounded-xs border border-line/40 p-3">
          <Label>More at {pct(c.target, 0)} hit rate</Label>
          <dd
            className="num font-display text-xl font-semibold text-ok"
            data-testid="cache-potential"
          >
            {usd(c.potential)}/mo
          </dd>
          <dd className="font-mono text-[11px] text-muted">if repeated input is cached</dd>
        </div>
      </dl>
      <div className="mt-4 overflow-x-auto">
        <table className="data-table w-full text-sm">
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" className="text-right">
                Hit rate
              </th>
              <th scope="col" className="text-right">
                Cache price
              </th>
              <th scope="col" className="text-right">
                Saved / mo
              </th>
              <th scope="col" className="text-right">
                More / mo
              </th>
            </tr>
          </thead>
          <tbody>
            {c.rows.slice(0, 8).map((r) => (
              <tr key={r.usage.raw}>
                <td>
                  <span className="flex items-center gap-2">
                    <CompanyBadge companyId={r.usage.companyId} size={16} />
                    {r.usage.name}
                  </span>
                </td>
                <td className="num text-right">{r.hitRate == null ? "–" : pct(r.hitRate)}</td>
                <td className="num text-right">
                  {r.estimated ? "≈" : ""}
                  {pct(r.readShare, 0)} of input
                </td>
                <td className="num text-right">{r.hitRate == null ? "–" : usd(r.realized)}</td>
                <td className="num text-right">{usd(r.potential)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ unit costs and reconciliation */

export function UnitsPanel({
  summary,
  records,
}: {
  summary: UsageSummary;
  records: readonly UsageRecord[];
}) {
  const units = useMemo(() => unitEconomics(summary), [summary]);
  const pcts = useMemo(() => requestPercentiles(records, summary), [records, summary]);
  const recon = useMemo(() => reconcile(summary), [summary]);
  if (units.length === 0 && !pcts && recon.length === 0) return null;
  return (
    <section aria-labelledby="units-title" className="panel p-5" data-testid="usage-units">
      <h2 id="units-title" className="text-xl">
        Cost per request and price check
      </h2>
      {pcts && (
        <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="usage-percentiles">
          {(
            [
              ["Median request", pcts.p50],
              ["90th percentile", pcts.p90],
              ["99th percentile", pcts.p99],
              ["Most expensive", pcts.max],
            ] as const
          ).map(([label, v]) => (
            <div key={label} className="rounded-xs border border-line/40 p-3">
              <Label>{label}</Label>
              <dd className="num font-display text-xl font-semibold">{perReq(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {units.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="data-table w-full text-sm">
            <caption className="sr-only">Cost and tokens per request by model</caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col" className="text-right">
                  Requests
                </th>
                <th scope="col" className="text-right">
                  $ / request
                </th>
                <th scope="col" className="text-right">
                  In / request
                </th>
                <th scope="col" className="text-right">
                  Out / request
                </th>
                <th scope="col" className="text-right">
                  Out : in
                </th>
              </tr>
            </thead>
            <tbody>
              {units.slice(0, 12).map((u) => (
                <tr key={u.usage.raw}>
                  <td>
                    {u.usage.name}
                    {u.overkill && (
                      <span className="chip ml-2 px-1.5! py-0! text-[10px]">
                        short requests, premium model
                      </span>
                    )}
                  </td>
                  <td className="num text-right">{compact(u.usage.requests)}</td>
                  <td className="num text-right">{perReq(u.costPerRequest)}</td>
                  <td className="num text-right">
                    {u.inPerRequest == null ? "–" : compact(u.inPerRequest)}
                  </td>
                  <td className="num text-right">
                    {u.outPerRequest == null ? "–" : compact(u.outPerRequest)}
                  </td>
                  <td className="num text-right">
                    {u.outRatio == null ? "–" : u.outRatio.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {recon.length > 0 && (
        <div className="mt-5" data-testid="usage-reconcile">
          <h3 className="text-lg">Billed vs list price</h3>
          <p className="mt-1 text-sm text-muted">
            Your tokens priced at OpenRouter&apos;s list (cache prices included) against what you
            were billed. A gap over 10% usually means long-context pricing, a fast or priority tier,
            a data-residency surcharge, your own provider key (BYOK), or a discount.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col" className="text-right">
                    Billed
                  </th>
                  <th scope="col" className="text-right">
                    At list price
                  </th>
                  <th scope="col" className="text-right">
                    Difference
                  </th>
                </tr>
              </thead>
              <tbody>
                {recon.slice(0, 8).map((r) => (
                  <tr key={r.usage.raw}>
                    <td>{r.usage.name}</td>
                    <td className="num text-right">{usd(r.billed)}</td>
                    <td className="num text-right">{usd(r.expected)}</td>
                    <td
                      className={`num text-right ${Math.abs(r.variance) > 0.1 ? "font-semibold text-warn" : ""}`}
                    >
                      {signedPct(r.variance, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
