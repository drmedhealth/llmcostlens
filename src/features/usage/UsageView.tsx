"use client";

import { Download, FileUp, Printer, ShieldCheck, Sparkles } from "lucide-react";
import { useMemo, useRef, useState, type DragEvent } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { HBarChart } from "@/components/charts/HBarChart";
import { CompanyBadge } from "@/components/ui/CompanyBadge";
import { Notice } from "@/components/ui/Notice";
import { compact, longDate, pct, signedPct, usd } from "@/lib/analytics/format";
import { baseSlug } from "@/lib/data/normalize";
import {
  ROLE_LABELS,
  detectColumns,
  detectCostUnit,
  guessWideMetric,
  looksWide,
  parseCsv,
  toRecords,
  wideToRecords,
  type ColumnMap,
  type ColumnRole,
  type CostUnit,
  type CsvTable,
  type UsageRecord,
  type WideMetric,
} from "@/lib/usage/csv";
import { jsonToTable, looksLikeJson } from "@/lib/usage/json";
import { listPrice, suggestSavings, summarize, usageTips } from "@/lib/usage/analyze";
import { findAnomalies, forecast } from "@/lib/usage/forecast";
import { cacheAnalysis, runRate } from "@/lib/usage/insights";
import { sampleUsageCsv } from "@/lib/usage/sample";
import type { TableData } from "@/lib/viz/exporting";
import { companyColor } from "@/lib/viz/palette";
import { useDataset } from "@/features/data/DataProvider";
import { useDataStore } from "@/stores/dataStore";
import { useSettingsStore } from "@/stores/settingsStore";

import { ActivityImport } from "./ActivityImport";
import {
  BreakdownPanel,
  CachePanel,
  ChangePanel,
  DailyPanel,
  ForecastPanel,
  USAGE_CITE,
  UnitsPanel,
} from "./InsightPanels";
import { KeyCheck } from "./KeyCheck";
import { Simulator } from "./Simulator";

const MAX_BYTES = 25 * 1024 * 1024;
const ROLES: readonly ColumnRole[] = [
  "date",
  "model",
  "cost",
  "tokens",
  "promptTokens",
  "completionTokens",
  "cachedTokens",
  "cacheWriteTokens",
  "reasoningTokens",
  "requests",
  "provider",
  "group",
];
const perM = (pricePerToken: number | null) =>
  pricePerToken == null ? "–" : `${usd(pricePerToken * 1e6)}/M`;
const CITE = USAGE_CITE;

interface Loaded {
  name: string;
  table: CsvTable;
  /** Recognised JSON shape ("OpenAI usage"), when the file was JSON. */
  shape?: string;
}

/** Models with real volume on OpenRouter in the last 7 days: candidates must be among them. */
function useProven(): Set<string> {
  const ds = useDataset();
  return useMemo(() => {
    const out = new Set<string>();
    if (!ds || ds.dates.length === 0) return out;
    const end = ds.dates.length;
    const ranked = ds.models
      .map((m, i) => ({
        m,
        t: (ds.series[i] ?? []).slice(Math.max(0, end - 7)).reduce((a, b) => a + b, 0),
      }))
      .filter((r) => !r.m.isOther && r.t > 0)
      .sort((a, b) => b.t - a.t)
      .slice(0, 40);
    for (const { m } of ranked) for (const s of m.slugs) out.add(baseSlug(s));
    return out;
  }, [ds]);
}

export function UsageView() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [map, setMap] = useState<ColumnMap>({});
  const [wide, setWide] = useState(false);
  const [wideMetric, setWideMetric] = useState<WideMetric>("cost");
  const [costUnit, setCostUnit] = useState<CostUnit>("usd");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const catalogue = useDataStore((s) => s.models);
  const catalogueStatus = useDataStore((s) => s.modelsStatus);
  const promptShare = useSettingsStore((s) => s.promptShare);
  const proven = useProven();

  const load = (name: string, text: string) => {
    let table: CsvTable;
    let shape: string | undefined;
    let unit: CostUnit | undefined;
    if (looksLikeJson(name, text)) {
      try {
        const j = jsonToTable(text);
        table = j.table;
        shape = j.shape;
        unit = j.costUnit;
      } catch (e) {
        setError(e instanceof Error ? e.message : "That JSON file could not be read.");
        return;
      }
    } else table = parseCsv(text);
    if (table.headers.length === 0 || table.rows.length === 0) {
      setError("That file has no rows. Export a CSV with one row per day or per model.");
      return;
    }
    const detected = detectColumns(table.headers);
    const isWide = looksWide(table, detected);
    setError(null);
    setMap(detected);
    setWide(isWide);
    setWideMetric(guessWideMetric(table));
    setCostUnit(unit ?? detectCostUnit(table.headers, detected));
    setLoaded({ name, table, shape });
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError("That file is larger than 25 MB. Export a shorter period or group by day.");
      return;
    }
    if (
      !/\.(csv|tsv|txt|json|jsonl|ndjson)$/i.test(file.name) &&
      !/csv|text|json/.test(file.type)
    ) {
      setError(
        "Please choose a CSV or JSON file (for example the Activity export from OpenRouter).",
      );
      return;
    }
    load(file.name, await file.text());
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void readFile(e.dataTransfer.files[0]);
  };

  const records = useMemo(() => {
    if (!loaded) return [];
    return wide && map.date !== undefined
      ? wideToRecords(loaded.table, map.date, wideMetric)
      : toRecords(loaded.table, map, { costUnit });
  }, [loaded, map, wide, wideMetric, costUnit]);
  const summary = useMemo(
    () => (records.length ? summarize(records, catalogue) : null),
    [records, catalogue],
  );
  const suggestions = useMemo(
    () => (summary ? suggestSavings(summary, catalogue, { promptShare, proven }) : []),
    [summary, catalogue, promptShare, proven],
  );
  const tips = useMemo(() => (summary ? usageTips(summary) : []), [summary]);

  return (
    <div className="container-page space-y-6 py-8">
      <p
        role="note"
        className="flex items-start gap-2 rounded-xs border border-line/40 bg-surface px-4 py-3 text-sm text-ink"
      >
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
        <span>
          <strong>Private by design.</strong> Your file is read and analysed inside this browser
          tab. It is never uploaded or stored, and closing the tab clears it. (Only a budget you
          type is remembered.)
        </span>
      </p>

      <section
        aria-labelledby="upload-title"
        className="grid gap-6 lg:grid-cols-[1.3fr_1fr] [&>*]:min-w-0"
      >
        <div className="panel p-5">
          <h2 id="upload-title" className="text-xl">
            1. Add your usage export
          </h2>
          {/* Drag and drop is a pointer shortcut only: the "Choose CSV file" button inside is the
              keyboard and screen-reader path, so this wrapper needs no role of its own. */}
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`mt-4 flex flex-col items-center gap-3 rounded-xs border-2 border-dashed p-6 text-center ${dragging ? "border-ink bg-surface-2" : "border-line/60"}`}
            data-testid="usage-drop"
          >
            <FileUp aria-hidden className="size-7 text-muted" />
            <p className="text-sm">Drop a CSV or JSON export here, or</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className="btn-accent btn-sm"
                onClick={() => inputRef.current?.click()}
              >
                Choose file
              </button>
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={() => load("sample-usage.csv (synthetic)", sampleUsageCsv())}
              >
                <Sparkles aria-hidden className="size-3.5" />
                Try a sample file
              </button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.tsv,.txt,.json,.jsonl,.ndjson,text/csv,application/json"
              className="sr-only"
              aria-label="Usage CSV or JSON file"
              data-testid="usage-file"
              onChange={(e) => void readFile(e.target.files?.[0])}
            />
          </div>
          {error && (
            <Notice tone="danger" className="mt-3" role="alert">
              {error}
            </Notice>
          )}
          {loaded && (
            <p className="mt-3 font-mono text-[11px] text-muted" data-testid="usage-loaded">
              Loaded {loaded.name}: {loaded.table.rows.length} rows, {loaded.table.headers.length}{" "}
              columns{loaded.shape ? ` · recognised as ${loaded.shape}` : ""}
            </p>
          )}
          <ActivityImport onLoad={load} />
        </div>
        <div className="panel p-5 text-sm">
          <h3 className="text-lg">Where to get the file</h3>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>
              <strong>OpenRouter</strong>: openrouter.ai/activity, group by Model, then the options
              menu, Export, CSV.
            </li>
            <li>
              <strong>OpenAI</strong> or <strong>Anthropic</strong>: the usage or cost page in your
              console, export as CSV. The JSON from their usage and cost APIs works too (Anthropic
              amounts in cents are converted).
            </li>
            <li>
              <strong>Google Cloud</strong> billing cost table, <strong>LiteLLM</strong> spend logs
              or <strong>Langfuse</strong> exports: CSV or JSON.
            </li>
            <li>
              Any CSV or JSON with a date, a model name and cost or tokens works. Cached tokens,
              provider and API key columns unlock more analysis. You can fix the columns below.
            </li>
          </ul>
        </div>
      </section>

      {loaded && (
        <details className="panel p-5" open={!summary} data-testid="usage-columns">
          <summary className="cursor-pointer text-lg font-semibold">2. Check the columns</summary>
          <p className="mt-2 text-sm text-muted">
            Detected automatically from the headers. Correct any that are wrong.
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />
            One column per model (a chart export)
          </label>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(wide ? (["date"] as const) : ROLES).map((role) => (
              <label key={role} className="flex flex-col gap-1 text-sm">
                <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
                  {ROLE_LABELS[role]}
                </span>
                <select
                  className="input py-1 text-sm"
                  value={map[role] ?? ""}
                  onChange={(e) =>
                    setMap((m) => ({
                      ...m,
                      [role]: e.target.value === "" ? undefined : Number(e.target.value),
                    }))
                  }
                >
                  <option value="">Not in file</option>
                  {loaded.table.headers.map((h, i) => (
                    <option key={`${h}-${i}`} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {!wide && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
                  Cost is in
                </span>
                <select
                  className="input py-1 text-sm"
                  value={costUnit}
                  onChange={(e) => setCostUnit(e.target.value as CostUnit)}
                  data-testid="cost-unit"
                >
                  <option value="usd">US dollars</option>
                  <option value="cents">US cents</option>
                  <option value="micros">Micros (millionths of a dollar)</option>
                </select>
              </label>
            )}
            {wide && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
                  The numbers are
                </span>
                <select
                  className="input py-1 text-sm"
                  value={wideMetric}
                  onChange={(e) => setWideMetric(e.target.value as WideMetric)}
                >
                  <option value="cost">Cost (USD)</option>
                  <option value="tokens">Tokens</option>
                  <option value="requests">Requests</option>
                </select>
              </label>
            )}
          </div>
          {!wide && map.model === undefined && (
            <Notice tone="warn" className="mt-3" role="status">
              Choose the column that holds the model name.
            </Notice>
          )}
        </details>
      )}

      {loaded && !summary && !error && (
        <Notice tone="warn" role="status">
          No usable rows yet. Check that the model column and a cost or tokens column are set.
        </Notice>
      )}

      {summary && (
        <Results
          summary={summary}
          records={records}
          suggestions={suggestions}
          tips={tips}
          catalogueReady={catalogueStatus === "ready"}
          proven={proven}
          fileName={loaded?.name ?? "usage"}
        />
      )}

      <KeyCheck />
    </div>
  );
}

function Results({
  summary,
  records,
  suggestions,
  tips,
  catalogueReady,
  proven,
  fileName,
}: {
  summary: ReturnType<typeof summarize>;
  records: readonly UsageRecord[];
  suggestions: ReturnType<typeof suggestSavings>;
  tips: ReturnType<typeof usageTips>;
  catalogueReady: boolean;
  proven: ReadonlySet<string>;
  fileName: string;
}) {
  const promptShare = useSettingsStore((s) => s.promptShare);
  const catalogue = useDataStore((s) => s.models);
  const rr = useMemo(() => runRate(summary.days, summary), [summary]);
  const measure = summary.hasCost ? "cost" : "tokens";
  const valueOf = (m: (typeof summary.models)[number]) => (measure === "cost" ? m.cost : m.tokens);
  const total = measure === "cost" ? summary.cost : summary.tokens;
  const fmt = measure === "cost" ? usd : compact;
  const bars = summary.models.slice(0, 12).map((m) => ({
    key: m.raw,
    label: m.name,
    value: valueOf(m),
    color: companyColor(m.companyId),
    detail: `${pct(valueOf(m) / (total || 1))} · ${m.company}`,
  }));
  const table: TableData = {
    columns: [
      { key: "model", label: "Model" },
      { key: "company", label: "Company" },
      { key: "cost", label: "Spend", numeric: true },
      { key: "share", label: "Share", numeric: true },
      { key: "tokens", label: "Tokens", numeric: true },
      { key: "eff", label: "Your $/M tokens", numeric: true },
      { key: "list", label: "List $/M (blended)", numeric: true },
    ],
    rows: summary.models.map((m) => ({
      model: m.match ? m.name : `${m.name} (not in OpenRouter's list)`,
      company: m.company,
      cost: summary.hasCost ? usd(m.cost) : "–",
      share: pct(valueOf(m) / (total || 1)),
      tokens: summary.hasTokens ? compact(m.tokens) : "–",
      eff: perM(m.effectivePrice),
      list: perM(m.match ? listPrice(m.match, promptShare) : null),
    })),
  };
  // Headline uses each model's FIRST pick (the closest step down, likeliest to hold quality),
  // not the biggest saving, which would assume the largest quality drop.
  const closestSaving = suggestions.reduce(
    (a, s) => a + (s.alternatives[0]?.monthlySaving ?? 0),
    0,
  );

  const report = () => {
    // Aggregates only: no raw rows, so the file is safe to share with a team.
    const f = forecast(summary.days.map((d) => ({ date: d.date, value: d.cost })));
    const data = {
      generatedBy: "LLMCostLens My usage (llmcostlens.com/my-usage)",
      source: fileName,
      period: { from: summary.first, to: summary.last, days: summary.spanDays },
      totals: {
        spendUsd: summary.hasCost ? summary.cost : null,
        tokens: summary.hasTokens ? summary.tokens : null,
        requests: summary.hasRequests ? summary.requests : null,
        per30DaysUsd: summary.hasCost ? summary.monthlyRate : null,
        last7DaysUsd: rr.last7,
      },
      forecast:
        f && summary.hasCost
          ? {
              month: f.month,
              monthToDate: f.monthToDate,
              monthEnd: f.monthEnd,
              range: [f.monthEndLow, f.monthEndHigh],
              next30: f.next30,
            }
          : null,
      unusualDays: findAnomalies(summary.days.map((d) => ({ date: d.date, value: d.cost }))),
      caching: summary.hasSplit ? cacheAnalysis(summary, 0.5) : null,
      models: summary.models.map((m) => ({
        name: m.name,
        company: m.company,
        spendUsd: m.cost,
        tokens: m.tokens,
        promptTokens: m.promptTokens,
        completionTokens: m.completionTokens,
        cachedTokens: m.cachedTokens,
        requests: m.requests,
      })),
      byKeyOrApp: summary.groups,
      byProvider: summary.providers,
      cheaperToTest: suggestions.map((s) => ({
        model: s.usage.name,
        alternatives: s.alternatives.map((a) => ({
          name: a.name,
          monthlySavingUsd: a.monthlySaving,
        })),
      })),
      tips: tips.map((t) => t.title),
    };
    const json = JSON.stringify(
      data,
      (k, v: unknown) => (k === "usage" || k === "match" ? undefined : v),
      2,
    );
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-spend-summary-${summary.last ?? "report"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" data-testid="usage-results">
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <button type="button" className="btn-outline btn-sm" onClick={report}>
          <Download aria-hidden className="size-3.5" />
          Download summary (JSON)
        </button>
        <button type="button" className="btn-outline btn-sm" onClick={() => window.print()}>
          <Printer aria-hidden className="size-3.5" />
          Print or save as PDF
        </button>
      </div>
      <dl className="panel grid grid-cols-2 p-0 sm:grid-cols-3 lg:grid-cols-6 [&>div]:border-r [&>div]:border-b [&>div]:border-line/40 [&>div]:p-4">
        <div className="bg-accent text-accent-ink">
          <dt className="font-mono text-[11px] tracking-wider text-accent-ink/80 uppercase">
            {summary.hasCost ? "Spend" : "Tokens"}
          </dt>
          <dd className="num font-display text-2xl font-semibold">{fmt(total)}</dd>
          <dd className="font-mono text-[11px]">
            {summary.first ? `${longDate(summary.first)} – ${longDate(summary.last)}` : "no dates"}
          </dd>
        </div>
        {summary.hasCost && (
          <div>
            <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
              Per 30 days
            </dt>
            <dd className="num font-display text-2xl font-semibold">{usd(summary.monthlyRate)}</dd>
            <dd className="font-mono text-[11px] text-muted">
              at your average daily rate · {usd(rr.annual)}/yr
            </dd>
          </div>
        )}
        {summary.hasCost && rr.last7 != null && (
          <div data-testid="usage-runrate">
            <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
              Last 7 days
            </dt>
            <dd className="num font-display text-2xl font-semibold">{usd(rr.last7)}</dd>
            <dd className="font-mono text-[11px] text-muted">
              {rr.wow == null
                ? `${usd(rr.monthly7)} per 30 days`
                : `${signedPct(rr.wow, 0)} vs the week before`}
            </dd>
          </div>
        )}
        {summary.hasTokens && summary.hasCost && (
          <div>
            <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">Tokens</dt>
            <dd className="num font-display text-2xl font-semibold">{compact(summary.tokens)}</dd>
            <dd className="font-mono text-[11px] text-muted">
              {perM(summary.cost / (summary.tokens || 1))} average
            </dd>
          </div>
        )}
        <div>
          <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">Models</dt>
          <dd className="num font-display text-2xl font-semibold">{summary.models.length}</dd>
          <dd className="font-mono text-[11px] text-muted">
            {summary.models.filter((m) => m.match).length} priced on OpenRouter
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
            Possible saving
          </dt>
          <dd className="num font-display text-2xl font-semibold" data-testid="usage-saving">
            {suggestions.length ? `${usd(closestSaving)}/mo` : "–"}
          </dd>
          <dd className="font-mono text-[11px] text-muted">with the closest cheaper picks</dd>
        </div>
      </dl>

      <ForecastPanel summary={summary} />

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr] [&>*]:min-w-0">
        <DailyPanel summary={summary} records={records} />
        <ChartPanel
          title={summary.hasCost ? "Spend by model" : "Tokens by model"}
          description={`Bar chart of ${measure} by model. Largest: ${summary.models[0]?.name ?? "none"}.`}
          table={table}
          citations={CITE}
          testId="usage-by-model"
        >
          <HBarChart data={bars} format={fmt} labelWidth={150} />
        </ChartPanel>
      </div>

      {(summary.groups.length > 0 || summary.providers.length > 0) && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr] [&>*]:min-w-0">
          <BreakdownPanel
            title="By API key, app or project"
            rows={summary.groups}
            summary={summary}
            testId="usage-by-group"
          />
          <BreakdownPanel
            title="By provider"
            rows={summary.providers}
            summary={summary}
            testId="usage-by-provider"
          />
        </div>
      )}

      <ChangePanel summary={summary} records={records} />
      <CachePanel summary={summary} />
      <UnitsPanel summary={summary} records={records} />

      <section aria-labelledby="savings-title" className="panel p-5" data-testid="usage-savings">
        <h2 id="savings-title" className="text-xl">
          Cheaper models to test
        </h2>
        <p className="mt-1 text-sm text-muted">
          Each pick costs at least 30% less at list price, has the context window you need, is not
          retiring, and has real recent volume on OpenRouter. Same-company options come first.
          Savings assume all of that model&apos;s tokens move and quality holds:{" "}
          <strong className="text-ink">test on your own prompts before switching.</strong>
        </p>
        {!catalogueReady ? (
          <p className="mt-4 text-sm text-muted">Loading OpenRouter&apos;s price list…</p>
        ) : suggestions.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            No clearly cheaper, widely used alternative for your main models, or none of them are in
            OpenRouter&apos;s price list. You may already be on good-value models.
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 lg:grid-cols-2">
            {suggestions.map((s) => (
              <li key={s.usage.raw} className="rounded-xs border border-line/40 p-4">
                <p className="flex items-center gap-2 font-semibold">
                  <CompanyBadge companyId={s.usage.companyId} />
                  {s.usage.name}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted">
                  {summary.hasCost ? `${usd(s.usage.cost)} · ` : ""}
                  {perM(s.currentPrice)} · {compact(s.monthlyTokens)} tokens / 30 days
                </p>
                <ol className="mt-3 space-y-2">
                  {s.alternatives.map((a) => (
                    <li
                      key={a.model.id}
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                    >
                      <CompanyBadge companyId={a.companyId} size={16} />
                      <span className="font-medium">{a.name}</span>
                      {a.sameCompany && (
                        <span className="chip px-1.5! py-0! text-[10px]">same company</span>
                      )}
                      <span className="ml-auto font-mono text-xs">
                        {perM(a.price)} ·{" "}
                        <span className="text-ok">save ~{usd(a.monthlySaving)}/mo</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Simulator
        summary={summary}
        catalogue={catalogue}
        proven={proven}
        promptShare={promptShare}
      />

      {tips.length > 0 && (
        <section aria-labelledby="tips-title" className="panel p-5" data-testid="usage-tips">
          <h2 id="tips-title" className="text-xl">
            Other ways to cut cost
          </h2>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {tips.map((t) => (
              <li key={t.id} className="rounded-xs border border-line/40 p-4">
                <p className="font-semibold">{t.title}</p>
                <p className="mt-1 text-sm text-muted">{t.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
