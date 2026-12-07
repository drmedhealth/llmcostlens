"use client";

import { useId, useMemo, useState } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { HBarChart } from "@/components/charts/HBarChart";
import { ScatterChart, type ScatterPoint } from "@/components/charts/ScatterChart";
import { SPEND_CAVEAT, blendedPrice, estimatedSpend, perMillion } from "@/lib/analytics/cost";
import { compact, pct, usd } from "@/lib/analytics/format";
import { groupSeries, rankGroups, type DayWindow } from "@/lib/analytics/series";
import { sum } from "@/lib/analytics/stats";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import { openRouterModelUrl } from "@/lib/data/modelsCache";
import type { Dataset } from "@/lib/data/normalize";
import { SLOT_COMPANIES, companyColor } from "@/lib/viz/palette";
import { DataGate } from "@/features/dashboard/DataGate";
import { FilterBar } from "@/features/dashboard/FilterBar";
import { useView } from "@/features/dashboard/useView";
import { PricingStatus } from "@/features/dashboard/PricingStatus";
import { useDataStore } from "@/stores/dataStore";
import { useSettingsStore } from "@/stores/settingsStore";

const PRICE_SOURCE =
  "List prices are looked up live from OpenRouter's public models API (openrouter.ai/models) and are not redistributed by this site.";

export function PromptShareSlider() {
  const id = useId();
  const p = useSettingsStore((s) => s.promptShare);
  const setP = useSettingsStore((s) => s.setPromptShare);
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="prompt-share">
      <label htmlFor={id} className="font-mono text-[11px] tracking-wider text-muted uppercase">
        Prompt share p
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={p}
        onChange={(e) => setP(Number(e.target.value))}
        aria-valuetext={`${Math.round(p * 100)}% prompt, ${Math.round((1 - p) * 100)}% completion`}
        className="w-40 accent-[rgb(var(--c-accent-text))]"
      />
      <output htmlFor={id} className="num text-sm">
        {Math.round(p * 100)}% in / {Math.round((1 - p) * 100)}% out
      </output>
    </div>
  );
}

function CostCharts({ ds, w }: { ds: Dataset; w: DayWindow }) {
  const p = useSettingsStore((s) => s.promptShare);
  const [focus, setFocus] = useState<string>("anthropic");
  const models = useMemo(
    () =>
      rankGroups(groupSeries(ds, "model"), w).filter((g) => !g.members[0]?.isOther && g.total > 0),
    [ds, w],
  );
  const priced = models
    .map((g) => {
      const m = g.members[0];
      if (!m) return null;
      const price = blendedPrice(m, p);
      const spend = estimatedSpend(m, g.total, p);
      return price == null || spend == null || price <= 0 ? null : { g, m, price, spend };
    })
    .filter((x) => x !== null);
  const unpriced = models.length - priced.length;
  const freeTokens = sum(
    models.filter((g) => g.members[0] && blendedPrice(g.members[0], p) === 0).map((g) => g.total),
  );

  const points: ScatterPoint[] = priced.map(({ g, price, spend }) => ({
    key: g.key,
    label: g.label,
    x: perMillion(price) ?? 0,
    y: g.total,
    size: spend,
    color: companyColor(g.companyId),
    highlighted: g.companyId === focus,
    rows: [
      { key: "c", label: "Company", value: g.company },
      { key: "p", label: "Blended $/M", value: usd(perMillion(price)) },
      { key: "t", label: "Tokens", value: compact(g.total) },
      { key: "s", label: "Est. spend", value: usd(spend) },
    ],
  }));

  const byCompany = new Map<
    string,
    { label: string; companyId: string; spend: number; tokens: number }
  >();
  for (const { g, spend } of priced) {
    const e = byCompany.get(g.companyId) ?? {
      label: g.company,
      companyId: g.companyId,
      spend: 0,
      tokens: 0,
    };
    e.spend += spend;
    e.tokens += g.total;
    byCompany.set(g.companyId, e);
  }
  const spendRows = [...byCompany.values()].sort((a, b) => b.spend - a.spend).slice(0, 15);
  const totalSpend = sum(spendRows.map((r) => r.spend));

  const companies = [...new Map(models.map((g) => [g.companyId, g.company])).entries()];
  const focusOptions = SLOT_COMPANIES.filter((c) => companies.some(([id]) => id === c));

  return (
    <div className="space-y-6">
      <ChartPanel
        title="Price vs volume"
        subtitle="Each dot is a model: blended list price (x, log) against tokens in the window (y, log). Dot area = estimated spend. Dashed lines mark the medians."
        description={`Log-log scatter of ${points.length} priced models. The highlighted company is ${
          companies.find(([id]) => id === focus)?.[1] ?? focus
        }.`}
        table={{
          columns: [
            { key: "model", label: "Model" },
            { key: "company", label: "Company" },
            { key: "price", label: "Blended $/M", numeric: true },
            { key: "tokens", label: "Tokens", numeric: true },
            { key: "spend", label: "Est. spend (USD)", numeric: true },
          ],
          rows: priced.map(({ g, price, spend }) => ({
            model: g.label,
            company: g.company,
            price: Number((perMillion(price) ?? 0).toFixed(4)),
            tokens: g.total,
            spend: Math.round(spend),
          })),
        }}
        notes={[
          SPEND_CAVEAT,
          TOKENIZER_CAVEAT,
          `${unpriced} model(s) without a positive list price are left out${freeTokens > 0 ? ` (${compact(freeTokens)} tokens on free models)` : ""}.`,
        ]}
        actions={
          <>
            <label htmlFor="focus-company" className="sr-only">
              Highlight company
            </label>
            <select
              id="focus-company"
              className="input w-40 py-1 text-sm"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            >
              {focusOptions.map((id) => (
                <option key={id} value={id}>
                  Highlight {companies.find(([c]) => c === id)?.[1] ?? id}
                </option>
              ))}
            </select>
          </>
        }
        testId="cost-scatter"
      >
        <ScatterChart
          points={points}
          xLabel="Blended list price, USD per million tokens (log)"
          yLabel="Tokens in window (log)"
          xFormat={(v) => usd(v)}
          yFormat={compact}
          quadrants={{
            topLeft: "cheap and popular",
            topRight: "premium and popular",
            bottomLeft: "cheap, niche",
            bottomRight: "premium, niche",
          }}
        />
      </ChartPanel>
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel
          title="Estimated spend by company"
          subtitle={`At list price with p = ${Math.round(p * 100)}% prompt tokens. Total ${usd(totalSpend)} for the top 15.`}
          description={`Horizontal bars of estimated spend. Largest: ${spendRows[0]?.label ?? "none"} at ${usd(spendRows[0]?.spend)}.`}
          table={{
            columns: [
              { key: "company", label: "Company" },
              { key: "spend", label: "Est. spend (USD)", numeric: true },
              { key: "share", label: "Share of spend", numeric: true },
              { key: "tokens", label: "Priced tokens", numeric: true },
            ],
            rows: spendRows.map((r) => ({
              company: r.label,
              spend: Math.round(r.spend),
              share: pct(r.spend / (totalSpend || 1)),
              tokens: r.tokens,
            })),
          }}
          notes={[SPEND_CAVEAT, TOKENIZER_CAVEAT]}
          testId="spend-chart"
        >
          <HBarChart
            data={spendRows.map((r) => ({
              key: r.companyId,
              label: r.label,
              value: r.spend,
              color: companyColor(r.companyId),
              detail: `${compact(r.tokens)} priced tokens`,
            }))}
            format={usd}
          />
        </ChartPanel>
        <ChartPanel
          title="List price per million tokens"
          subtitle="Top models by volume. Prices from OpenRouter's public models list."
          description="Table of prompt, completion and blended prices per million tokens."
          table={{
            columns: [
              { key: "model", label: "Model" },
              { key: "prompt", label: "Prompt $/M", numeric: true },
              { key: "completion", label: "Completion $/M", numeric: true },
              { key: "blended", label: "Blended $/M", numeric: true },
            ],
            rows: priced.slice(0, 40).map(({ g, m, price }) => ({
              model: g.label,
              prompt: perMillion(m.promptPrice),
              completion: perMillion(m.completionPrice),
              blended: Number((perMillion(price) ?? 0).toFixed(4)),
            })),
          }}
          notes={[SPEND_CAVEAT, PRICE_SOURCE]}
          testId="price-table"
        >
          <div className="max-h-[420px] overflow-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col" className="n">
                    In $/M
                  </th>
                  <th scope="col" className="n">
                    Out $/M
                  </th>
                  <th scope="col" className="n">
                    Blended
                  </th>
                </tr>
              </thead>
              <tbody>
                {priced.slice(0, 40).map(({ g, m, price }) => (
                  <tr key={g.key}>
                    <td>
                      <a
                        href={openRouterModelUrl(m.key)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 hover:underline"
                      >
                        <span
                          aria-hidden
                          className="inline-block size-2.5"
                          style={{ backgroundColor: companyColor(g.companyId) }}
                        />
                        {g.label}
                        <span className="sr-only">(prices on OpenRouter, opens in a new tab)</span>
                      </a>
                    </td>
                    <td className="n">{usd(perMillion(m.promptPrice))}</td>
                    <td className="n">{usd(perMillion(m.completionPrice))}</td>
                    <td className="n font-semibold">{usd(perMillion(price))}</td>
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

export function CostView() {
  const { w } = useView();
  const pricing = useDataStore((s) => s.modelsStatus);
  return (
    <div className="container-page space-y-6 py-8">
      <FilterBar>
        <PromptShareSlider />
      </FilterBar>
      <PricingStatus />
      <DataGate>{(ds) => (pricing === "ready" ? <CostCharts ds={ds} w={w} /> : null)}</DataGate>
    </div>
  );
}
