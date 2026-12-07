"use client";

import { useMemo, useState } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { LineChart, type PointMark, type Region } from "@/components/charts/LineChart";
import { ShareStackChart } from "@/components/charts/ShareStackChart";
import { WaterfallChart } from "@/components/charts/WaterfallChart";
import { Legend } from "@/components/charts/primitives";
import { Segmented } from "@/components/ui/Segmented";
import { tokenRegimes } from "@/lib/analytics/changepoint";
import { concentrationSeries } from "@/lib/analytics/concentration";
import { decomposeGrowth, launchCohorts } from "@/lib/analytics/decompose";
import { compact, longDate, pct, signedPct } from "@/lib/analytics/format";
import { ANOMALY_WINDOW, ANOMALY_Z } from "@/lib/analytics/robust";
import { groupSeries, sliceValues, type DayWindow } from "@/lib/analytics/series";
import { hhiBand } from "@/lib/analytics/stats";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import { OTHER_COMPANY, type Dataset } from "@/lib/data/normalize";
import { companyColor } from "@/lib/viz/palette";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";
import { matchesCompany, useViewStore } from "@/features/dashboard/viewStore";

import { anomalyLog, candidateSeries, type Level } from "./derive";

function SeriesPicker({
  level,
  setLevel,
  options,
  value,
  setValue,
}: {
  level: Level;
  setLevel: (l: Level) => void;
  options: { key: string; label: string }[];
  value: string;
  setValue: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Analyse"
        size="sm"
        value={level}
        onChange={setLevel}
        options={[
          { value: "company", label: "Companies" },
          { value: "model", label: "Models" },
        ]}
      />
      <label className="sr-only" htmlFor="insight-series">
        Series to analyse
      </label>
      <select
        id="insight-series"
        data-testid="insight-series"
        className="input w-56 py-1 text-sm"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function SeriesAnalysis({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const company = useViewStore((s) => s.company);
  const [level, setLevel] = useState<Level>("company");
  const [picked, setPicked] = useState("");
  const candidates = useMemo(() => candidateSeries(ds, w, level, company), [ds, w, level, company]);
  const current = candidates.find((g) => g.key === picked) ?? candidates[0];
  const dates = useMemo(() => ds.dates.slice(w.start, w.end + 1), [ds, w]);
  const log = useMemo(() => anomalyLog(ds, w, candidates, level), [ds, w, candidates, level]);
  const values = useMemo(() => (current ? sliceValues(current.values, w) : []), [current, w]);
  const anomalies = log.filter((a) => a.key === current?.key);
  const points: PointMark[] = anomalies.map((a) => ({
    index: a.index - w.start,
    value: a.value,
    label: `${a.direction === "spike" ? "Spike" : "Drop"}: robust z ${a.z.toFixed(1)}, expected about ${compact(a.expected)}`,
    direction: a.direction === "spike" ? "up" : "down",
  }));
  const regimes = useMemo(() => tokenRegimes(values), [values]);
  const regions: Region[] = regimes.segments.map((s, i) => ({
    from: s.start,
    to: s.end + 1 >= values.length ? s.end : s.end + 1,
    label: `≈ ${compact(Math.expm1(s.mean))}/day`,
    tone: (i % 2) as 0 | 1,
  }));
  const levelLine = values.map((_, d) => {
    const seg = regimes.segments.find((s) => d >= s.start && d <= s.end);
    return seg && d >= seg.start ? Math.expm1(seg.mean) : null;
  });
  const color = current ? companyColor(current.companyId) : "rgb(var(--c-ink))";
  const options = candidates.map((g) => ({ key: g.key, label: g.label }));
  const picker = (
    <SeriesPicker
      level={level}
      setLevel={(l) => {
        setLevel(l);
        setPicked("");
      }}
      options={options}
      value={current?.key ?? ""}
      setValue={setPicked}
    />
  );
  if (!current) return <p className="text-sm text-muted">No series with traffic in this window.</p>;
  return (
    <div className="space-y-6">
      <div className="panel p-3">{picker}</div>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title={`Anomalies: ${current.label}`}
          subtitle={`Daily tokens (log scale). Triangles mark days whose robust z-score against the previous ${ANOMALY_WINDOW} days is beyond ±${ANOMALY_Z}.`}
          description={`${anomalies.length} anomalous days for ${current.label} in the window.`}
          table={{
            columns: [
              { key: "date", label: "Date" },
              { key: "tokens", label: "Tokens", numeric: true },
              { key: "z", label: "Robust z", numeric: true },
              { key: "expected", label: "Expected (rolling median)", numeric: true },
            ],
            rows: dates.map((date, i) => {
              const a = anomalies.find((x) => x.index - w.start === i);
              return {
                date,
                tokens: values[i] ?? 0,
                z: a ? Number(a.z.toFixed(2)) : null,
                expected: a ? Math.round(a.expected) : null,
              };
            }),
          }}
          notes={[
            "Robust z = (ln(1 + tokens) − rolling median) / (1.4826 × rolling MAD), with the day itself left out of its own reference window.",
          ]}
          testId="anomaly-chart"
        >
          <LineChart
            dates={dates}
            series={[{ key: "v", label: current.label, color, values }]}
            points={points}
            log
            yFormat={compact}
          />
        </ChartPanel>
        <ChartPanel
          title={`Regimes: ${current.label}`}
          subtitle={`Binary segmentation of log tokens with a BIC penalty: ${regimes.changepoints.length} change${regimes.changepoints.length === 1 ? "" : "s"} in level. Alternating bands are the regimes; the step line is each regime's level.`}
          description={`Changepoints for ${current.label}: ${regimes.changepoints.map((c) => dates[c] ?? "").join(", ") || "none"}.`}
          table={{
            columns: [
              { key: "from", label: "From" },
              { key: "to", label: "To" },
              { key: "days", label: "Days", numeric: true },
              { key: "level", label: "Typical tokens/day", numeric: true },
            ],
            rows: regimes.segments.map((s) => ({
              from: dates[s.start] ?? "",
              to: dates[s.end] ?? "",
              days: s.end - s.start + 1,
              level: Math.round(Math.expm1(s.mean)),
            })),
          }}
          notes={[
            "A split is kept only when it lowers the squared error by more than 2 × ln(n) × σ² (BIC for one extra mean and one location); σ is estimated from day-to-day differences. Minimum regime: 7 days.",
          ]}
          legend={
            <Legend
              items={[
                { key: "d", label: "Daily tokens", color, kind: "line" },
                { key: "l", label: "Regime level", color: "rgb(var(--c-ink))", kind: "line" },
              ]}
            />
          }
          testId="regime-chart"
        >
          <LineChart
            dates={dates}
            series={[
              { key: "v", label: current.label, color, values, width: 1.25 },
              {
                key: "lvl",
                label: "Regime level",
                color: "rgb(var(--c-ink))",
                values: levelLine,
                width: 2,
              },
            ]}
            regions={regions}
            log
            yFormat={compact}
          />
        </ChartPanel>
      </div>
      <ChartPanel
        title="Anomaly log"
        subtitle={`Every flagged day in the window across the top ${candidates.length} ${level === "company" ? "companies" : "models"}, newest first.`}
        description={`${log.length} anomalies in the window.`}
        table={{
          columns: [
            { key: "date", label: "Date" },
            { key: "series", label: level === "company" ? "Company" : "Model" },
            { key: "kind", label: "Kind" },
            { key: "tokens", label: "Tokens", numeric: true },
            { key: "expected", label: "Expected", numeric: true },
            { key: "z", label: "Robust z", numeric: true },
          ],
          rows: log.map((a) => ({
            date: a.date,
            series: a.label,
            kind: a.direction,
            tokens: a.value,
            expected: Math.round(a.expected),
            z: Number(a.z.toFixed(2)),
          })),
        }}
        testId="anomaly-log"
      >
        {log.length === 0 ? (
          <p className="text-sm text-muted">No anomalies in this window.</p>
        ) : (
          <div className="max-h-[320px] overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">{level === "company" ? "Company" : "Model"}</th>
                  <th scope="col">Kind</th>
                  <th scope="col" className="n">
                    Tokens
                  </th>
                  <th scope="col" className="n">
                    Expected
                  </th>
                  <th scope="col" className="n">
                    z
                  </th>
                </tr>
              </thead>
              <tbody>
                {log.slice(0, 60).map((a) => (
                  <tr key={`${a.key}-${a.index}`}>
                    <td className="num">{a.date}</td>
                    <td>
                      <button
                        type="button"
                        className="text-left hover:underline"
                        onClick={() => setPicked(a.key)}
                      >
                        {a.label}
                      </button>
                    </td>
                    <td>
                      <span aria-hidden>{a.direction === "spike" ? "▲ " : "▼ "}</span>
                      {a.direction}
                    </td>
                    <td className="n">{compact(a.value)}</td>
                    <td className="n">{compact(a.expected)}</td>
                    <td className="n">{a.z.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartPanel>
    </div>
  );
}

function MarketStructure({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const company = useViewStore((s) => s.company);
  const dates = useMemo(() => ds.dates.slice(w.start, w.end + 1), [ds, w]);
  const companies = useMemo(
    () => groupSeries(ds, "company").filter((g) => g.key !== OTHER_COMPANY),
    [ds],
  );
  const decomposition = useMemo(
    () =>
      decomposeGrowth(
        companies.filter((g) => matchesCompany(company, g.companyId)),
        w,
      ),
    [companies, w, company],
  );
  const cohorts = useMemo(() => launchCohorts(ds), [ds]);
  const conc = useMemo(
    () => concentrationSeries(companies, ds.dates.length).slice(w.start, w.end + 1),
    [companies, ds, w],
  );
  const cohortSeries = cohorts.map((c, i) => ({
    key: c.key,
    label: c.label,
    color: `var(--seq-${Math.min(6, Math.round((i * 6) / Math.max(1, cohorts.length - 1)))})`,
    values: sliceValues(c.shares, w),
  }));
  const lastConc = conc[conc.length - 1];
  const span = decomposition.span;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="Where the growth came from"
          subtitle={`Average tokens per day in the first ${span} vs the last ${span} days of the window, split by company${company === "all" ? "" : " (filtered)"}. Total ${signedPct(decomposition.growth)}.`}
          description={`Waterfall from ${compact(decomposition.totalBefore)} to ${compact(decomposition.totalAfter)} tokens a day. Largest contribution: ${decomposition.items[0]?.label ?? "none"}.`}
          table={{
            columns: [
              { key: "company", label: "Company" },
              { key: "before", label: "Before (avg/day)", numeric: true },
              { key: "after", label: "After (avg/day)", numeric: true },
              { key: "delta", label: "Change (avg/day)", numeric: true },
              { key: "contribution", label: "Contribution to growth", numeric: true },
            ],
            rows: decomposition.items.map((i) => ({
              company: i.label,
              before: Math.round(i.before),
              after: Math.round(i.after),
              delta: Math.round(i.delta),
              contribution: signedPct(i.contribution),
            })),
          }}
          notes={[
            "Contributions add up exactly to total growth: growth = Σ (after − before) / total before. Ends are 7-day averages so weekday cycles cancel. The 'other' row (models outside the daily top 50) is excluded.",
            TOKENIZER_CAVEAT,
          ]}
          testId="growth-waterfall"
        >
          <WaterfallChart
            start={decomposition.totalBefore}
            steps={decomposition.items.map((i) => ({
              key: i.key,
              label: i.label,
              delta: i.delta,
              color: companyColor(i.companyId),
              detail: `${signedPct(i.contribution)} of total growth`,
            }))}
            startLabel={`Start (${longDate(dates[0])})`}
            endLabel={`End (${longDate(dates[dates.length - 1])})`}
            format={compact}
          />
        </ChartPanel>
        <ChartPanel
          title="Launch cohorts"
          subtitle="Share of identified tokens by the month each model launched (last six months separately, older pooled). Darker = newer."
          description={`Stacked share of tokens by launch cohort. Latest day: ${cohortSeries.map((c) => `${c.label} ${pct(c.values[c.values.length - 1] ?? 0)}`).join(", ")}.`}
          table={{
            columns: [
              { key: "date", label: "Date" },
              ...cohortSeries.map((c) => ({ key: c.key, label: c.label, numeric: true })),
            ],
            rows: dates.map((date, d) => ({
              date,
              ...Object.fromEntries(cohortSeries.map((c) => [c.key, pct(c.values[d] ?? 0, 2)])),
            })),
          }}
          notes={[
            "Launch month = catalogue creation month when known, else the month of the first day in the daily top 50. Models present on the first day of the data count as Earlier.",
          ]}
          legend={
            <Legend
              items={cohortSeries.map((c) => ({ key: c.key, label: c.label, color: c.color }))}
            />
          }
          testId="cohort-chart"
        >
          <ShareStackChart dates={dates} series={cohortSeries} />
        </ChartPanel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="Concentration (HHI)"
          subtitle={`Herfindahl-Hirschman Index across companies. Latest: ${Math.round(lastConc?.hhi ?? 0).toLocaleString("en-US")} (${hhiBand(lastConc?.hhi ?? 0)}).`}
          description="HHI of company shares over time."
          table={{
            columns: [
              { key: "date", label: "Date" },
              { key: "hhi", label: "HHI", numeric: true },
              { key: "n", label: "Companies", numeric: true },
            ],
            rows: dates.map((date, d) => ({
              date,
              hhi: Math.round(conc[d]?.hhi ?? 0),
              n: conc[d]?.n ?? 0,
            })),
          }}
          notes={["Reading bands follow the 2023 US DOJ/FTC merger guidelines (1,000 and 1,800)."]}
          testId="hhi-insight"
        >
          <LineChart
            dates={dates}
            series={[
              {
                key: "hhi",
                label: "HHI",
                color: "rgb(var(--c-ink))",
                values: conc.map((c) => c.hhi),
              },
            ]}
            zones={[
              {
                from: 1000,
                to: 1800,
                label: "moderately concentrated",
                color: "rgb(var(--c-surface-2))",
              },
            ]}
            yFormat={(v) => Math.round(v).toLocaleString("en-US")}
          />
        </ChartPanel>
        <ChartPanel
          title="Top-1, top-3 share and Gini"
          subtitle={`Latest: top-1 ${pct(lastConc?.top1)}, top-3 ${pct(lastConc?.top3)}, Gini ${(lastConc?.gini ?? 0).toFixed(2)}.`}
          description="Share of the largest one and three companies and the Gini coefficient over time."
          table={{
            columns: [
              { key: "date", label: "Date" },
              { key: "top1", label: "Top-1 share", numeric: true },
              { key: "top3", label: "Top-3 share", numeric: true },
              { key: "gini", label: "Gini", numeric: true },
            ],
            rows: dates.map((date, d) => ({
              date,
              top1: pct(conc[d]?.top1 ?? 0, 2),
              top3: pct(conc[d]?.top3 ?? 0, 2),
              gini: Number((conc[d]?.gini ?? 0).toFixed(3)),
            })),
          }}
          notes={[
            "All three are on 0–1. Gini is over companies with any tokens that day (0 = equal, near 1 = one company holds almost all).",
          ]}
          legend={
            <Legend
              items={[
                { key: "t1", label: "Top-1 share", color: "rgb(var(--c-ink))", kind: "line" },
                { key: "t3", label: "Top-3 share", color: "rgb(var(--c-cyan))", kind: "line" },
                { key: "g", label: "Gini", color: "rgb(var(--c-flare))", kind: "line" },
              ]}
            />
          }
          testId="concentration-chart"
        >
          <LineChart
            dates={dates}
            series={[
              {
                key: "t1",
                label: "Top-1 share",
                color: "rgb(var(--c-ink))",
                values: conc.map((c) => c.top1),
              },
              {
                key: "t3",
                label: "Top-3 share",
                color: "rgb(var(--c-cyan))",
                values: conc.map((c) => c.top3),
              },
              {
                key: "g",
                label: "Gini",
                color: "rgb(var(--c-flare))",
                values: conc.map((c) => c.gini),
                dashed: true,
              },
            ]}
            yDomain={[0, 1]}
            yFormat={(v) => v.toFixed(1)}
          />
        </ChartPanel>
      </div>
    </div>
  );
}

export function InsightsView() {
  const { w } = useView();
  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar />
      <DataGate>
        {(ds) => (
          <>
            <SeriesAnalysis ds={ds} w={w} />
            <MarketStructure ds={ds} w={w} />
          </>
        )}
      </DataGate>
    </div>
  );
}
