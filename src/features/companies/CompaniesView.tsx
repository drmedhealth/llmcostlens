"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { LineChart } from "@/components/charts/LineChart";
import { Legend } from "@/components/charts/primitives";
import { ShareStackChart } from "@/components/charts/ShareStackChart";
import { SmallMultiples } from "@/components/charts/SmallMultiples";
import { Treemap, type TreeCompany } from "@/components/charts/Treemap";
import { estimatedSpend } from "@/lib/analytics/cost";
import { compact, pct, signedPct, usd } from "@/lib/analytics/format";
import {
  groupSeries,
  hhiSeries,
  rankGroups,
  sliceValues,
  type DayWindow,
  type GroupSeries,
} from "@/lib/analytics/series";
import { hhi, hhiBand, movingAverage, periodChange, sum } from "@/lib/analytics/stats";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import { OTHER_COMPANY, type Dataset } from "@/lib/data/normalize";
import { companyColor } from "@/lib/viz/palette";
import { DataGate } from "@/features/dashboard/DataGate";
import { slottedCompanies } from "@/features/dashboard/derive";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";
import { useDataStore } from "@/stores/dataStore";
import { useSettingsStore } from "@/stores/settingsStore";

const HHI_NOTE =
  "HHI = sum of squared company shares (0 to 10,000), the 'other' row excluded. Bands follow the 2023 US DOJ/FTC merger guidelines (above 1,800 highly concentrated; 1,000 to 1,800 moderately) and are reading aids only: this is one marketplace, not a market definition.";

function companyTree(ds: Dataset, w: DayWindow): TreeCompany[] {
  const companies = new Map<string, TreeCompany>();
  const families = new Map<string, TreeCompany["children"][number]>();
  ds.models.forEach((m, i) => {
    if (m.isOther) return;
    const value = sum(sliceValues(ds.series[i] ?? [], w));
    if (value <= 0) return;
    let c = companies.get(m.companyId);
    if (!c) {
      c = { key: m.companyId, label: m.company, color: companyColor(m.companyId), children: [] };
      companies.set(m.companyId, c);
    }
    const fk = `${m.companyId}::${m.family}`;
    let f = families.get(fk);
    if (!f) {
      f = { key: fk, label: m.family, children: [] };
      families.set(fk, f);
      c.children.push(f);
    }
    f.children.push({ key: m.key, label: m.name, value });
  });
  return [...companies.values()];
}

function CompanyIndex({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const router = useRouter();
  const promptShare = useSettingsStore((s) => s.promptShare);
  const pricing = useDataStore((s) => s.modelsStatus);
  const tree = useMemo(() => companyTree(ds, w), [ds, w]);
  const slotted = useMemo(() => slottedCompanies(ds), [ds]);
  const companies = useMemo(
    () => groupSeries(ds, "company").filter((g) => g.key !== OTHER_COMPANY),
    [ds],
  );
  const ranked = useMemo(() => rankGroups(companies, w), [companies, w]);
  const dates = ds.dates.slice(w.start, w.end + 1);
  const windowTotal = sum(sliceValues(ds.totals, w)) || 1;

  const hhiDaily = useMemo(
    () => sliceValues(hhiSeries(companies, ds.dates.length), w),
    [companies, ds, w],
  );
  const hhiMa = movingAverage(hhiDaily, 7);
  const hhiNow = hhi(ranked.map((r) => r.total));

  const multiples = slotted.map((g) => {
    const values = sliceValues(g.values, w);
    return {
      key: g.key,
      label: g.label,
      color: companyColor(g.companyId),
      values,
      stat: `${pct(sum(values) / windowTotal)} · ${signedPct(periodChange(g.values, 7, w.end))} WoW`,
    };
  });

  const spendOf = (g: GroupSeries) =>
    sum(
      g.members.map(
        (m) =>
          estimatedSpend(
            m,
            sum(sliceValues(ds.series[ds.models.indexOf(m)] ?? [], w)),
            promptShare,
          ) ?? 0,
      ),
    );

  return (
    <div className="space-y-6">
      <ChartPanel
        title="Tokens by company, family and model"
        subtitle="Area = tokens in the window. Select a tile to open that model."
        description={`Treemap of tokens. Largest companies: ${ranked
          .slice(0, 3)
          .map((r) => `${r.label} ${pct(r.total / windowTotal)}`)
          .join(", ")}.`}
        table={{
          columns: [
            { key: "company", label: "Company" },
            { key: "family", label: "Family" },
            { key: "model", label: "Model" },
            { key: "tokens", label: "Tokens", numeric: true },
          ],
          rows: tree.flatMap((c) =>
            c.children.flatMap((f) =>
              f.children.map((m) => ({
                company: c.label,
                family: f.label,
                model: m.label,
                tokens: m.value,
              })),
            ),
          ),
        }}
        notes={[
          TOKENIZER_CAVEAT,
          "OpenRouter's aggregated 'other' row is not shown: it has no company.",
        ]}
        testId="treemap"
      >
        <Treemap
          data={tree}
          format={compact}
          onSelect={(key) => router.push(`/models?m=${encodeURIComponent(key)}`)}
        />
      </ChartPanel>

      <ChartPanel
        title="Daily tokens per company"
        subtitle="Small multiples, one per company. Toggle between a shared y-scale (compare size) and independent scales (compare shape)."
        description={`Small multiple area charts of daily tokens for ${multiples.map((m) => m.label).join(", ")}.`}
        table={{
          columns: [
            { key: "date", label: "Date" },
            ...multiples.map((m) => ({ key: m.key, label: m.label, numeric: true })),
          ],
          rows: dates.map((date, d) => ({
            date,
            ...Object.fromEntries(multiples.map((m) => [m.key, m.values[d] ?? 0])),
          })),
        }}
        notes={[TOKENIZER_CAVEAT]}
        testId="small-multiples"
      >
        <SmallMultiples items={multiples} format={compact} />
      </ChartPanel>

      {/* min-w-0 on grid items: charts inside must shrink to the column, not widen the page. */}
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr] [&>*]:min-w-0">
        <ChartPanel
          title="Market concentration (HHI)"
          subtitle={`Window HHI ${Math.round(hhiNow).toLocaleString("en-US")}: ${hhiBand(hhiNow)}. Daily value and 7-day average.`}
          description={`Line chart of the daily Herfindahl-Hirschman Index across companies. Over the window it is ${Math.round(hhiNow)}, ${hhiBand(hhiNow)}.`}
          table={{
            columns: [
              { key: "date", label: "Date" },
              { key: "hhi", label: "HHI", numeric: true },
              { key: "ma", label: "7-day avg", numeric: true },
            ],
            rows: dates.map((date, d) => ({
              date,
              hhi: Math.round(hhiDaily[d] ?? 0),
              ma: hhiMa[d] == null ? null : Math.round(hhiMa[d] ?? 0),
            })),
          }}
          notes={[HHI_NOTE]}
          legend={
            <Legend
              items={[
                { key: "d", label: "Daily HHI", color: "rgb(var(--c-cyan))", kind: "line" },
                { key: "m", label: "7-day average", color: "rgb(var(--c-ink))", kind: "line" },
              ]}
            />
          }
          testId="hhi-chart"
        >
          <LineChart
            dates={dates}
            series={[
              {
                key: "d",
                label: "Daily HHI",
                color: "rgb(var(--c-cyan))",
                values: hhiDaily,
                width: 1.25,
              },
              { key: "m", label: "7-day average", color: "rgb(var(--c-ink))", values: hhiMa },
            ]}
            zones={[
              {
                from: 1800,
                to: 10000,
                label: "highly concentrated",
                color: "rgb(var(--c-danger) / 0.07)",
              },
              {
                from: 1000,
                to: 1800,
                label: "moderately concentrated",
                color: "rgb(var(--c-warn) / 0.07)",
              },
            ]}
            yFormat={(v) => Math.round(v).toLocaleString("en-US")}
            yDomain={[0, Math.max(2200, Math.max(...hhiDaily, 0) * 1.1)]}
          />
        </ChartPanel>
        <section className="panel p-4 sm:p-5" aria-labelledby="co-table">
          <h2 id="co-table" className="text-lg sm:text-xl">
            Companies
          </h2>
          <div className="mt-3 max-h-[380px] overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col" className="n">
                    Share
                  </th>
                  <th scope="col" className="n">
                    WoW
                  </th>
                  <th scope="col" className="n">
                    Est. spend
                  </th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((g) => (
                  <tr key={g.key}>
                    <td>
                      <Link
                        href={`/companies?c=${encodeURIComponent(g.key)}`}
                        className="inline-flex items-center gap-1.5 font-medium hover:underline"
                      >
                        <span
                          aria-hidden
                          className="inline-block size-2.5"
                          style={{ backgroundColor: companyColor(g.companyId) }}
                        />
                        {g.label}
                      </Link>
                    </td>
                    <td className="n">{pct(g.total / windowTotal)}</td>
                    <td className="n">{signedPct(periodChange(g.values, 7, w.end))}</td>
                    <td className="n">{pricing === "ready" ? usd(spendOf(g)) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 font-mono text-[11px] text-muted">{TOKENIZER_CAVEAT}</p>
        </section>
      </div>
    </div>
  );
}

const FAMILY_SLOTS = 6;

function CompanyDetail({ ds, w, id }: { ds: Dataset; w: DayWindow; id: string }) {
  const families = useMemo(
    () => groupSeries(ds, "family").filter((g) => g.companyId === id),
    [ds, id],
  );
  const models = useMemo(
    () =>
      rankGroups(
        groupSeries(ds, "model").filter((g) => g.companyId === id),
        w,
      ),
    [ds, id, w],
  );
  const ranked = rankGroups(families, w).filter((g) => g.total > 0);
  const dates = ds.dates.slice(w.start, w.end + 1);
  const top = ranked.slice(0, FAMILY_SLOTS);
  const rest = ranked.slice(FAMILY_SLOTS);
  const stack = [
    ...top.map((g, i) => ({
      key: g.key,
      label: g.label,
      color: `var(--series-${i + 1})`,
      values: sliceValues(g.values, w),
    })),
    ...(rest.length
      ? [
          {
            key: "rest",
            label: "Other families",
            color: "var(--series-other)",
            values: dates.map((_, d) => sum(rest.map((g) => g.values[w.start + d] ?? 0))),
          },
        ]
      : []),
  ];
  const label = models[0]?.company ?? id;
  const companyTotal = sum(models.map((m) => m.total));
  const windowTotal = sum(sliceValues(ds.totals, w)) || 1;

  return (
    <div className="space-y-6" data-testid="company-detail">
      <div>
        <Link href="/companies" className="btn-ghost -ml-2.5 btn-sm">
          <ArrowLeft aria-hidden className="size-3.5" /> All companies
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span
            aria-hidden
            className="inline-block size-4"
            style={{ backgroundColor: companyColor(id) }}
          />
          <h2 className="text-2xl sm:text-3xl">{label}</h2>
          <span className="chip">{pct(companyTotal / windowTotal)} of tokens</span>
          <span className="chip">{compact(companyTotal)} tokens</span>
        </div>
      </div>
      {models.length === 0 ? (
        <p className="panel p-5 text-sm" role="status">
          No traffic for this company in the window.
        </p>
      ) : (
        <>
          <ChartPanel
            title={`${label}: tokens by model family`}
            subtitle="Stacked daily tokens per family. Colours identify families within this chart only."
            description={`Stacked area of daily tokens by family for ${label}. Largest family: ${top[0]?.label ?? "none"}.`}
            table={{
              columns: [
                { key: "date", label: "Date" },
                ...stack.map((s) => ({ key: s.key, label: s.label, numeric: true })),
              ],
              rows: dates.map((date, d) => ({
                date,
                ...Object.fromEntries(stack.map((s) => [s.key, s.values[d] ?? 0])),
              })),
            }}
            notes={[TOKENIZER_CAVEAT]}
            legend={
              <Legend items={stack.map((s) => ({ key: s.key, label: s.label, color: s.color }))} />
            }
            testId="family-chart"
          >
            <ShareStackChart dates={dates} series={stack} expand={false} valueFormat={compact} />
          </ChartPanel>
          <section className="panel p-4 sm:p-5" aria-labelledby="co-models">
            <h2 id="co-models" className="text-lg sm:text-xl">
              Models
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Family</th>
                    <th scope="col" className="n">
                      Tokens
                    </th>
                    <th scope="col" className="n">
                      Share of {label}
                    </th>
                    <th scope="col" className="n">
                      WoW
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {models
                    .filter((m) => m.total > 0)
                    .map((m) => (
                      <tr key={m.key}>
                        <td>
                          <Link
                            href={`/models?m=${encodeURIComponent(m.key)}`}
                            className="font-medium hover:underline"
                          >
                            {m.label}
                          </Link>
                        </td>
                        <td className="text-muted">{m.members[0]?.family}</td>
                        <td className="n">{compact(m.total)}</td>
                        <td className="n">{pct(m.total / (companyTotal || 1))}</td>
                        <td className="n">{signedPct(periodChange(m.values, 7, w.end))}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export function CompaniesView() {
  const params = useSearchParams();
  const id = params.get("c");
  const { w } = useView();
  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar />
      <DataGate>
        {(ds) => (id ? <CompanyDetail ds={ds} w={w} id={id} /> : <CompanyIndex ds={ds} w={w} />)}
      </DataGate>
    </div>
  );
}
