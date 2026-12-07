"use client";

import { useEffect, useMemo, useState } from "react";

import { useCitation } from "@/components/charts/ChartPanel";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { HBarChart } from "@/components/charts/HBarChart";
import { LineChart } from "@/components/charts/LineChart";
import { ShareStackChart } from "@/components/charts/ShareStackChart";
import { Legend } from "@/components/charts/primitives";
import { Notice } from "@/components/ui/Notice";
import { longDate, pct, signedPoints } from "@/lib/analytics/format";
import {
  OTHER_POOL,
  compareSources,
  divergence,
  linearTrend,
  rankAgreement,
  rollingMean,
  spendVsTokens,
} from "@/lib/analytics/sources";
import { mean } from "@/lib/analytics/stats";
import { companyLabel, type Dataset } from "@/lib/data/normalize";
import {
  MARKETPLACE_CAVEAT,
  VERCEL_LABS_PATH,
  VERCEL_LEADERBOARD_URL,
  VERCEL_MODELS_PATH,
  companyShares,
  loadVercel,
  mapVercelModel,
  vercelCitation,
  type VercelSnapshot,
} from "@/lib/data/vercel";
import { SLOT_COMPANIES, companyColor, slotOf } from "@/lib/viz/palette";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";

type Loaded = { labs: VercelSnapshot; models: VercelSnapshot };
let cache: Promise<Loaded> | null = null;
function loadBoth(): Promise<Loaded> {
  cache ??= Promise.all([loadVercel(VERCEL_LABS_PATH), loadVercel(VERCEL_MODELS_PATH)]).then(
    ([labs, models]) => ({ labs, models }),
  );
  cache.catch(() => {
    cache = null;
  });
  return cache;
}

function useVercel(): { data: Loaded | null; error: string | null } {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadBoth()
      .then((d) => !cancelled && setData(d))
      .catch(
        (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Load failed"),
      );
    return () => {
      cancelled = true;
    };
  }, []);
  return { data, error };
}

const OTHER = "__other";

/**
 * Slot companies plus one "Other" stack, from a source's shares on the given date indices.
 * Everything without a palette slot (and the pooled bucket) is summed into Other.
 */
function slottedStack(shares: ReadonlyMap<string, readonly number[]>, idx: readonly number[]) {
  const slots = SLOT_COMPANIES.map((id) => ({
    key: id,
    label: companyLabel(id),
    color: companyColor(id),
    values: idx.map((d) => shares.get(id)?.[d] ?? 0),
  }));
  const other = {
    key: OTHER,
    label: "Other",
    color: "var(--series-other)",
    values: idx.map((d) => {
      let t = 0;
      for (const [id, arr] of shares)
        if (id === OTHER_POOL || slotOf(id) === null) t += arr[d] ?? 0;
      return t;
    }),
  };
  return [...slots.filter((s) => s.values.some((v) => v > 0)), other];
}

const SCOPE_NOTE =
  "Like with like: both charts are shares of that source's total tokens. Companies present in both sources are named; every other company, and OpenRouter's long tail outside its daily top 50, is pooled into Other on each side.";

const SAMPLE_NOTE =
  "This deployment ships synthetic sample OpenRouter data, so the cross-source views (OpenRouter shares, divergence, rank agreement) are hidden: synthetic numbers against Vercel's real ones would mean nothing. They appear once the first real snapshot is published, or with an OpenRouter key in Settings.";

function Sources({ ds, data }: { ds: Dataset; data: Loaded }) {
  // Cross-source divergence and rank agreement are daily trends: at least 30 days.
  const { tw: w } = useView();
  const orCite = useCitation();
  const vCite = vercelCitation(data.labs.meta);
  const cites = [orCite, vCite];
  const cmp = useMemo(() => compareSources(ds, data.labs.rows), [ds, data]);
  const from = ds.dates[w.start] ?? "";
  const to = ds.dates[w.end] ?? "";
  const sample = ds.meta.sample === true;
  const idx = useMemo(
    () =>
      cmp.dates
        .map((d, i) => ({ d, i }))
        .filter(({ d }) => d >= from && d <= to)
        .map(({ i }) => i),
    [cmp, from, to],
  );
  const dates = idx.map((i) => cmp.dates[i] ?? "");
  const orStack = useMemo(() => slottedStack(cmp.openrouter, idx), [cmp, idx]);
  const vStack = useMemo(() => slottedStack(cmp.vercel, idx), [cmp, idx]);
  const legendItems = [...new Map([...orStack, ...vStack].map((s) => [s.key, s])).values()].map(
    (s) => ({ key: s.key, label: s.label, color: s.color }),
  );
  const top = cmp.companies.slice(0, 5);
  const gaps = top.map((c) => ({
    key: c.id,
    label: c.label,
    color: companyColor(c.id),
    values: rollingMean(idx.map((i) => divergence(cmp, c.id)[i] ?? 0)),
  }));
  let gapMax = 0.05;
  for (const g of gaps)
    for (const v of g.values) if (v != null) gapMax = Math.max(gapMax, Math.abs(v));
  const rhoAll = useMemo(() => rankAgreement(cmp), [cmp]);
  const rho = idx.map((i) => rhoAll[i] ?? null);
  const rho7 = rollingMean(rho);
  const trend = linearTrend(rho);
  const rhoMean = mean(rho.filter((v): v is number => v != null));
  const earn = useMemo(() => spendVsTokens(data.labs.rows, from, to), [data, from, to]);
  const models = useMemo(() => {
    const totals = new Map<string, { sum: number; days: Set<string> }>();
    const days = new Set<string>();
    for (const r of data.models.rows) {
      if (r.metric !== "tokens" || r.date < from || r.date > to) continue;
      days.add(r.date);
      const t = totals.get(r.name) ?? { sum: 0, days: new Set() };
      t.sum += r.share_percent / 100;
      totals.set(r.name, t);
    }
    const n = days.size || 1;
    return [...totals.entries()]
      .map(([name, t]) => ({ ...mapVercelModel(name), share: t.sum / n }))
      .filter((m) => m.companyId !== "other")
      .sort((a, b) => b.share - a.share)
      .slice(0, 12);
  }, [data, from, to]);

  if (sample) return <VercelOnly data={data} from={from} to={to} models={models} earn={earn} />;

  if (dates.length === 0)
    return (
      <Notice tone="warn" title="No overlapping dates">
        The window has no dates covered by both sources. Vercel&rsquo;s export starts on{" "}
        {data.labs.meta.start_date}; widen the window.
      </Notice>
    );

  const stackTable = (series: typeof orStack) => ({
    columns: [
      { key: "date", label: "Date" },
      ...series.map((s) => ({ key: s.key, label: s.label, numeric: true })),
    ],
    rows: dates.map((date, d) => ({
      date,
      ...Object.fromEntries(series.map((s) => [s.key, pct(s.values[d] ?? 0, 2)])),
    })),
  });
  const caveat = MARKETPLACE_CAVEAT;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="OpenRouter: token share by company"
          subtitle={`Share of all OpenRouter tokens, ${longDate(dates[0])} to ${longDate(dates[dates.length - 1])}. Companies not on Vercel, and models outside the daily top 50, are in Other.`}
          description="Stacked daily token share by company on OpenRouter."
          table={stackTable(orStack)}
          notes={[SCOPE_NOTE, caveat]}
          citations={cites}
          legend={<Legend items={legendItems} />}
          testId="sources-openrouter"
        >
          <ShareStackChart dates={dates} series={orStack} height={260} />
        </ChartPanel>
        <ChartPanel
          title="Vercel AI Gateway: token share by lab"
          subtitle="Share of all AI Gateway tokens by lab, same dates, mapped onto the same companies. Labs not on OpenRouter are in Other."
          description="Stacked daily token share by company on Vercel AI Gateway."
          table={stackTable(vStack)}
          notes={[SCOPE_NOTE, caveat]}
          citations={cites}
          legend={<Legend items={legendItems} />}
          testId="sources-vercel"
        >
          <ShareStackChart dates={dates} series={vStack} height={260} />
        </ChartPanel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="Divergence: Vercel minus OpenRouter"
          subtitle="Gap in each source's share of its total tokens, percentage points, 7-day average, for companies in both. Above zero: the company does better on Vercel."
          description={`Share gap by company. Latest: ${gaps.map((g) => `${g.label} ${signedPoints(g.values[g.values.length - 1] ?? 0)}`).join(", ")}.`}
          table={{
            columns: [
              { key: "date", label: "Date" },
              ...gaps.map((g) => ({ key: g.key, label: g.label, numeric: true })),
            ],
            rows: dates.map((date, d) => ({
              date,
              ...Object.fromEntries(
                gaps.map((g) => [
                  g.key,
                  g.values[d] == null ? null : signedPoints(g.values[d] ?? 0, 2),
                ]),
              ),
            })),
          }}
          notes={[SCOPE_NOTE, caveat]}
          citations={cites}
          legend={
            <Legend
              items={gaps.map((g) => ({
                key: g.key,
                label: g.label,
                color: g.color,
                kind: "line" as const,
              }))}
            />
          }
          testId="sources-divergence"
        >
          <LineChart
            dates={dates}
            series={gaps}
            baseline={0}
            yDomain={[-gapMax * 1.1, gapMax * 1.1]}
            yFormat={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(0)} pp`}
          />
        </ChartPanel>
        <ChartPanel
          title="Rank agreement (Spearman's ρ)"
          subtitle={`Do the two sources rank companies the same way? ρ = 1 identical order, 0 unrelated. Mean ${rhoMean.toFixed(2)}${trend ? `; trend ${trend.slope * 30 >= 0 ? "+" : "−"}${Math.abs(trend.slope * 30).toFixed(3)} per 30 days` : ""}.`}
          description={`Daily Spearman rank correlation between OpenRouter and Vercel company shares, mean ${rhoMean.toFixed(2)}.`}
          table={{
            columns: [
              { key: "date", label: "Date" },
              { key: "rho", label: "Spearman ρ", numeric: true },
              { key: "rho7", label: "7-day mean", numeric: true },
            ],
            rows: dates.map((date, d) => ({
              date,
              rho: rho[d] == null ? null : Number((rho[d] ?? 0).toFixed(3)),
              rho7: rho7[d] == null ? null : Number((rho7[d] ?? 0).toFixed(3)),
            })),
          }}
          notes={[
            `Each day ranks the ${cmp.companies.length} companies present in both sources (the pooled Other is not a company) and takes Spearman's ρ (Pearson correlation of average ranks). The trend is an OLS slope of daily ρ on time.`,
            caveat,
          ]}
          citations={cites}
          legend={
            <Legend
              items={[
                { key: "r", label: "Daily ρ", color: "rgb(var(--c-line))", kind: "line" },
                { key: "r7", label: "7-day mean", color: "rgb(var(--c-ink))", kind: "line" },
              ]}
            />
          }
          testId="sources-rho"
        >
          <LineChart
            dates={dates}
            series={[
              { key: "r", label: "Daily ρ", color: "rgb(var(--c-line))", values: rho, width: 1.25 },
              { key: "r7", label: "7-day mean", color: "rgb(var(--c-ink))", values: rho7 },
            ]}
            baseline={0}
            yDomain={[-1, 1]}
            yFormat={(v) => v.toFixed(1)}
          />
        </ChartPanel>
      </div>
      <VercelDetail earn={earn} models={models} vCite={vCite} />
    </div>
  );
}

type Earn = ReturnType<typeof spendVsTokens>;
type TopModel = ReturnType<typeof mapVercelModel> & { share: number };

/** Vercel-only panels: spend per token and top models (no OpenRouter data involved). */
function VercelDetail({
  earn,
  models,
  vCite,
}: {
  earn: Earn;
  models: readonly TopModel[];
  vCite: string;
}) {
  const caveat = MARKETPLACE_CAVEAT;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <ChartPanel
        title="Who earns per token (Vercel)"
        subtitle="Spend share ÷ token share over the window. 2.0× = a lab takes twice its token share of spend; under 1× = cheap tokens."
        description={`Spend-per-token index by lab. Highest: ${[...earn].sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))[0]?.label ?? "none"}.`}
        table={{
          columns: [
            { key: "lab", label: "Lab" },
            { key: "tokens", label: "Token share", numeric: true },
            { key: "spend", label: "Spend share", numeric: true },
            { key: "ratio", label: "Spend ÷ tokens", numeric: true },
          ],
          rows: earn.map((e) => ({
            lab: e.label,
            tokens: pct(e.tokenShare, 2),
            spend: pct(e.spendShare, 2),
            ratio: e.ratio == null ? null : Number(e.ratio.toFixed(2)),
          })),
        }}
        notes={[
          "Labs with under 0.2% of tokens are left out (their ratios are noise). Vercel reports shares only, never amounts.",
          caveat,
        ]}
        citations={[vCite]}
        testId="sources-earn"
      >
        <HBarChart
          data={[...earn]
            .sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))
            .map((e) => ({
              key: e.id,
              label: e.label,
              value: e.ratio ?? 0,
              color: companyColor(e.id),
              detail: `${pct(e.spendShare)} of spend on ${pct(e.tokenShare)} of tokens`,
            }))}
          format={(v) => `${v.toFixed(2)}×`}
        />
      </ChartPanel>
      <ChartPanel
        title="Top models on Vercel AI Gateway"
        subtitle="Average daily token share over the window. Display names are mapped to companies by tested rules; unknown names are auto-labelled."
        description={`Top Vercel models by token share: ${models
          .slice(0, 3)
          .map((m) => m.name)
          .join(", ")}.`}
        table={{
          columns: [
            { key: "model", label: "Model (Vercel name)" },
            { key: "company", label: "Company" },
            { key: "mapped", label: "Mapping" },
            { key: "share", label: "Avg token share", numeric: true },
          ],
          rows: models.map((m) => ({
            model: m.name,
            company: m.company,
            mapped: m.mapped ? "rule" : "auto-label",
            share: pct(m.share, 2),
          })),
        }}
        notes={[
          "Vercel lists the top models per day plus an Other row, which is left out here.",
          caveat,
        ]}
        citations={[vCite]}
        testId="sources-models"
      >
        <HBarChart
          data={models.map((m) => ({
            key: m.name,
            label: m.name,
            value: m.share,
            color: companyColor(m.companyId),
            detail: m.company,
          }))}
          format={(v) => pct(v)}
        />
      </ChartPanel>
    </div>
  );
}

/**
 * Sample mode: the OpenRouter rankings are synthetic, so nothing is compared with Vercel's real
 * data. Only Vercel's own views are shown, with a note saying why.
 */
function VercelOnly({
  data,
  from,
  to,
  models,
  earn,
}: {
  data: Loaded;
  from: string;
  to: string;
  models: readonly TopModel[];
  earn: Earn;
}) {
  const vCite = vercelCitation(data.labs.meta);
  const shares = useMemo(() => companyShares(data.labs.rows, "tokens"), [data]);
  const idx = shares.dates
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => d >= from && d <= to)
    .map(({ i }) => i);
  const dates = idx.map((i) => shares.dates[i] ?? "");
  const stack = slottedStack(shares.byCompany, idx);
  return (
    <div className="space-y-6">
      <Notice tone="info" title="Sample data: Vercel views only">
        <span data-testid="sources-sample-note">{SAMPLE_NOTE}</span>
      </Notice>
      <ChartPanel
        title="Vercel AI Gateway: token share by lab"
        subtitle={`Share of all AI Gateway tokens by lab${dates.length ? `, ${longDate(dates[0])} to ${longDate(dates[dates.length - 1])}` : ""}. Labs without a colour slot are in Other.`}
        description="Stacked daily token share by company on Vercel AI Gateway."
        table={{
          columns: [
            { key: "date", label: "Date" },
            ...stack.map((s) => ({ key: s.key, label: s.label, numeric: true })),
          ],
          rows: dates.map((date, d) => ({
            date,
            ...Object.fromEntries(stack.map((s) => [s.key, pct(s.values[d] ?? 0, 2)])),
          })),
        }}
        notes={[MARKETPLACE_CAVEAT]}
        citations={[vCite]}
        legend={
          <Legend items={stack.map((s) => ({ key: s.key, label: s.label, color: s.color }))} />
        }
        testId="sources-vercel"
      >
        <ShareStackChart dates={dates} series={stack} height={260} />
      </ChartPanel>
      <VercelDetail earn={earn} models={models} vCite={vCite} />
    </div>
  );
}

export function SourcesView() {
  const { data, error } = useVercel();
  return (
    <div className="container-page space-y-6 py-8">
      <Notice tone="warn" title="Different marketplaces, different customers">
        {MARKETPLACE_CAVEAT} OpenRouter is a developer marketplace; Vercel AI Gateway serves
        Vercel&rsquo;s customers (mostly web apps and agents). Vercel publishes shares only. Data:{" "}
        <a
          href={VERCEL_LEADERBOARD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Vercel AI Gateway leaderboards<span className="sr-only"> (opens in a new tab)</span>
        </a>
        , refreshed daily at build time because the export cannot be read from a browser.
      </Notice>
      <FilterBar />
      {error ? (
        <Notice tone="danger" title="Vercel data failed to load" role="alert">
          {error}
        </Notice>
      ) : !data ? (
        <div
          className="skeleton h-72"
          role="status"
          aria-busy="true"
          aria-label="Loading Vercel data"
        />
      ) : (
        <DataGate>{(ds) => <Sources ds={ds} data={data} />}</DataGate>
      )}
    </div>
  );
}
