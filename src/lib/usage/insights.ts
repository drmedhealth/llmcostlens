import type { ModelRecord } from "@/lib/data/schemas";

import { listPrice, type ModelUsage, type UsageSummary } from "./analyze";
import type { UsageRecord } from "./csv";

/**
 * Deeper analysis of a usage summary. Every figure is an estimate built from the user's own
 * tokens and OpenRouter's public list prices; the UI says so next to each one.
 */

/**
 * Cache-read price as a share of the input price, used only when OpenRouter's list has no
 * cache price for the model (providers' published defaults, December 2026; individual models
 * vary, so results are labelled estimates).
 */
export const DEFAULT_CACHE_READ: Readonly<Record<string, number>> = {
  anthropic: 0.1,
  openai: 0.1,
  google: 0.1,
  deepseek: 0.1,
  "x-ai": 0.25,
};
/** Companies whose APIs bill batch jobs at about half price. */
export const BATCH_COMPANIES: ReadonlySet<string> = new Set(["anthropic", "openai", "google"]);
const BATCH_DISCOUNT = 0.5;

const perMonth = (s: UsageSummary) => 30 / Math.max(1, s.spanDays);

function cachePrices(
  u: ModelUsage,
): { input: number; read: number; write: number; estimated: boolean } | null {
  const m = u.match;
  if (!m || m.prompt == null || m.prompt <= 0) return null;
  const fallback = DEFAULT_CACHE_READ[u.companyId];
  const read = m.cacheRead ?? (fallback != null ? m.prompt * fallback : null);
  if (read == null || read >= m.prompt) return null;
  const write = m.cacheWrite ?? (u.companyId === "anthropic" ? m.prompt * 1.25 : m.prompt);
  return { input: m.prompt, read, write, estimated: m.cacheRead == null };
}

export interface CacheRow {
  usage: ModelUsage;
  /** Cached share of input tokens, when the file reports cached tokens. */
  hitRate: number | null;
  /** Saved per 30 days by the caching already happening (read discount minus write premium). */
  realized: number;
  /** Further saving per 30 days if the hit rate rose to the target. */
  potential: number;
  readShare: number;
  estimated: boolean;
}

export interface CacheAnalysis {
  rows: CacheRow[];
  hitRate: number | null;
  realized: number;
  potential: number;
  target: number;
}

/** Prompt-cache savings already made and still available at a target hit rate. */
export function cacheAnalysis(summary: UsageSummary, target = 0.5): CacheAnalysis {
  const f = perMonth(summary);
  const rows: CacheRow[] = [];
  for (const u of summary.models) {
    if (u.promptTokens <= 0) continue;
    const p = cachePrices(u);
    if (!p) continue;
    const hitRate = summary.hasCache ? Math.min(1, u.cachedTokens / u.promptTokens) : null;
    const realized =
      (u.cachedTokens * (p.input - p.read) - u.cacheWriteTokens * Math.max(0, p.write - p.input)) *
      f;
    const extra = Math.max(0, target * u.promptTokens - u.cachedTokens);
    const potential = extra * (p.input - p.read) * f;
    rows.push({
      usage: u,
      hitRate,
      realized,
      potential,
      readShare: p.read / p.input,
      estimated: p.estimated,
    });
  }
  rows.sort((a, b) => b.potential - a.potential);
  const prompt = summary.models.reduce((a, m) => a + m.promptTokens, 0);
  return {
    rows,
    hitRate: summary.hasCache && prompt > 0 ? summary.cachedTokens / prompt : null,
    realized: rows.reduce((a, r) => a + r.realized, 0),
    potential: rows.reduce((a, r) => a + r.potential, 0),
    target,
  };
}

export interface ReconcileRow {
  usage: ModelUsage;
  billed: number;
  /** What the same tokens cost at OpenRouter's list prices (cache prices included). */
  expected: number;
  /** (billed - expected) / expected. */
  variance: number;
}

/**
 * Billed cost against list price for each model with a split of input and output tokens. Gaps
 * point at things a daily export cannot show: long-context tiers, priority or fast modes, data
 * residency surcharges, BYOK, discounts or credits.
 */
export function reconcile(summary: UsageSummary): ReconcileRow[] {
  if (!summary.hasCost || !summary.hasSplit) return [];
  const out: ReconcileRow[] = [];
  for (const u of summary.models) {
    const m = u.match;
    if (!m || m.prompt == null || m.completion == null || u.cost <= 0) continue;
    if (u.promptTokens + u.completionTokens <= 0) continue;
    const p = cachePrices(u);
    const read = p?.read ?? m.prompt;
    const write = p?.write ?? m.prompt;
    const plain = Math.max(0, u.promptTokens - u.cachedTokens - u.cacheWriteTokens);
    const expected =
      plain * m.prompt +
      u.cachedTokens * read +
      u.cacheWriteTokens * write +
      u.completionTokens * m.completion;
    if (expected <= 0) continue;
    out.push({ usage: u, billed: u.cost, expected, variance: (u.cost - expected) / expected });
  }
  return out.sort((a, b) => Math.abs(b.billed - b.expected) - Math.abs(a.billed - a.expected));
}

export interface PeriodChange {
  /** Days in each period compared. */
  window: number;
  previous: { from: string; to: string; cost: number; tokens: number };
  current: { from: string; to: string; cost: number; tokens: number };
  /** Change from using more or fewer tokens at the old average price. */
  volume: number;
  /** Change from shifting tokens between models of different prices. */
  mix: number;
  /** Change from the same models getting cheaper or dearer per token. */
  rate: number;
  hasTokens: boolean;
  movers: { name: string; previous: number; current: number; delta: number }[];
}

const DAY = 86_400_000;
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/**
 * The last 7 days against the 7 before (or 30 against 30 when the file covers 60+ days),
 * with the change split into volume, mix and rate.
 */
export function periodChange(
  records: readonly UsageRecord[],
  summary: UsageSummary,
): PeriodChange | null {
  if (!summary.last || summary.spanDays < 14 || !summary.hasCost) return null;
  const window = summary.spanDays >= 60 ? 30 : 7;
  const curFrom = shift(summary.last, -(window - 1));
  const prevTo = shift(curFrom, -1);
  const prevFrom = shift(prevTo, -(window - 1));
  const names = new Map(summary.models.map((m) => [m.raw, m.name]));
  type Acc = { cost: number; tokens: number };
  const prev = new Map<string, Acc>();
  const cur = new Map<string, Acc>();
  for (const r of records) {
    if (!r.date || r.date < prevFrom || r.date > summary.last) continue;
    const bucket = r.date >= curFrom ? cur : prev;
    const key = r.model.trim();
    const a = bucket.get(key) ?? { cost: 0, tokens: 0 };
    a.cost += r.cost ?? 0;
    a.tokens += r.tokens ?? 0;
    bucket.set(key, a);
  }
  const total = (m: Map<string, Acc>) =>
    [...m.values()].reduce((a, v) => ({ cost: a.cost + v.cost, tokens: a.tokens + v.tokens }), {
      cost: 0,
      tokens: 0,
    });
  const P = total(prev);
  const C = total(cur);
  const hasTokens = P.tokens > 0 && C.tokens > 0;
  let volume = 0;
  let rate = 0;
  if (hasTokens) {
    volume = (C.tokens - P.tokens) * (P.cost / P.tokens);
    for (const [k, c] of cur) {
      const p = prev.get(k);
      if (!p || p.tokens <= 0 || c.tokens <= 0) continue;
      rate += c.tokens * (c.cost / c.tokens - p.cost / p.tokens);
    }
  }
  const mix = hasTokens ? C.cost - P.cost - volume - rate : 0;
  const keys = new Set([...prev.keys(), ...cur.keys()]);
  const movers = [...keys]
    .map((k) => {
      const p = prev.get(k)?.cost ?? 0;
      const c = cur.get(k)?.cost ?? 0;
      return { name: names.get(k) ?? k, previous: p, current: c, delta: c - p };
    })
    .filter((m) => m.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 5);
  return {
    window,
    previous: { from: prevFrom, to: prevTo, ...P },
    current: { from: curFrom, to: summary.last, ...C },
    volume,
    mix,
    rate,
    hasTokens,
    movers,
  };
}

export interface UnitRow {
  usage: ModelUsage;
  costPerRequest: number | null;
  inPerRequest: number | null;
  outPerRequest: number | null;
  /** Output tokens per input token. */
  outRatio: number | null;
  /** Short requests on a premium-priced model: a likely candidate for a smaller model. */
  overkill: boolean;
}

/** Blended list price above which a model counts as premium, per token ($5 per million). */
const PREMIUM = 5e-6;

export function unitEconomics(summary: UsageSummary): UnitRow[] {
  return summary.models
    .filter((u) => u.requests > 0)
    .map((u) => {
      const inPer = summary.hasSplit ? u.promptTokens / u.requests : null;
      const outPer = summary.hasSplit ? u.completionTokens / u.requests : null;
      const price = u.match ? listPrice(u.match, 0.8) : null;
      return {
        usage: u,
        costPerRequest: summary.hasCost ? u.cost / u.requests : null,
        inPerRequest: inPer,
        outPerRequest: outPer,
        outRatio:
          summary.hasSplit && u.promptTokens > 0 ? u.completionTokens / u.promptTokens : null,
        overkill:
          price != null &&
          price >= PREMIUM &&
          inPer != null &&
          outPer != null &&
          inPer < 2000 &&
          outPer < 300,
      };
    });
}

export interface Percentiles {
  n: number;
  p50: number;
  p90: number;
  p99: number;
  max: number;
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? 0;
  return a + (b - a) * (pos - lo);
}

/**
 * Cost per request when the file has one row per request (LiteLLM, Langfuse, own logs): no
 * requests column (or every count is 1), and many rows per day. Null for daily summaries.
 */
export function requestPercentiles(
  records: readonly UsageRecord[],
  summary: UsageSummary,
): Percentiles | null {
  if (!summary.hasCost || records.length < 50) return null;
  if (records.some((r) => r.requests != null && r.requests !== 1)) return null;
  if (records.length / Math.max(1, summary.spanDays) < 5) return null;
  const costs = records
    .map((r) => r.cost)
    .filter((c): c is number => c != null)
    .sort((a, b) => a - b);
  if (costs.length < 50) return null;
  return {
    n: costs.length,
    p50: quantile(costs, 0.5),
    p90: quantile(costs, 0.9),
    p99: quantile(costs, 0.99),
    max: costs[costs.length - 1] ?? 0,
  };
}

export interface Move {
  /** `ModelUsage.raw` of the model to move from. */
  from: string;
  to: ModelRecord;
  /** 0..1 of that model's traffic. */
  share: number;
}

export interface Scenario {
  moves: Move[];
  /** Target cache hit rate for input tokens (0..1), applied where caching prices are known. */
  cacheHit: number;
  /** Share of traffic (0..1) that could run as batch jobs at about half price. */
  batchShare: number;
}

export interface Simulation {
  baseline: number;
  projected: number;
  lines: { label: string; delta: number }[];
}

/**
 * Monthly spend under a scenario. Each lever is applied to the baseline independently and the
 * effects are added, so overlapping levers (moving traffic AND caching it) are approximate.
 */
export function simulate(
  summary: UsageSummary,
  scenario: Scenario,
  promptShare: number,
): Simulation {
  const f = perMonth(summary);
  const baseline = summary.monthlyRate;
  const lines: Simulation["lines"] = [];
  for (const mv of scenario.moves) {
    const u = summary.models.find((m) => m.raw === mv.from);
    if (!u || mv.share <= 0) continue;
    const p =
      u.promptTokens + u.completionTokens > 0
        ? u.promptTokens / (u.promptTokens + u.completionTokens)
        : promptShare;
    const toPrice = listPrice(mv.to, p);
    const current = u.effectivePrice ?? (u.match ? listPrice(u.match, p) : null);
    if (toPrice == null || current == null || current <= 0) continue;
    const tokens = u.tokens > 0 ? u.tokens : u.cost / current;
    const delta = (tokens * mv.share * toPrice - u.cost * mv.share) * f;
    lines.push({
      label: `${Math.round(mv.share * 100)}% of ${u.name} to ${mv.to.name.replace(/^[^:]+:\s*/, "")}`,
      delta,
    });
  }
  if (scenario.cacheHit > 0) {
    const c = cacheAnalysis(summary, scenario.cacheHit);
    if (c.potential > 0)
      lines.push({
        label: `Cache ${Math.round(scenario.cacheHit * 100)}% of input`,
        delta: -c.potential,
      });
  }
  if (scenario.batchShare > 0) {
    const eligible = summary.models
      .filter((m) => BATCH_COMPANIES.has(m.companyId))
      .reduce((a, m) => a + m.cost, 0);
    const delta = -eligible * scenario.batchShare * BATCH_DISCOUNT * f;
    if (delta < 0)
      lines.push({
        label: `Batch ${Math.round(scenario.batchShare * 100)}% of eligible traffic`,
        delta,
      });
  }
  const projected = Math.max(0, baseline + lines.reduce((a, l) => a + l.delta, 0));
  return { baseline, projected, lines };
}

export interface RunRate {
  last7: number | null;
  prior7: number | null;
  /** Spend per 30 days at the last 7 days' rate. */
  monthly7: number | null;
  /** Week-over-week change (0.1 = +10%). */
  wow: number | null;
  annual: number;
}

export function runRate(
  days: readonly { date: string; cost: number }[],
  summary: UsageSummary,
): RunRate {
  const annual = (summary.monthlyRate / 30) * 365;
  if (!summary.last || summary.spanDays < 7)
    return { last7: null, prior7: null, monthly7: null, wow: null, annual };
  const from7 = shift(summary.last, -6);
  const from14 = shift(summary.last, -13);
  const sum = (a: string, b: string) =>
    days.filter((d) => d.date >= a && d.date <= b).reduce((t, d) => t + d.cost, 0);
  const last7 = sum(from7, summary.last);
  const prior7 = summary.spanDays >= 14 ? sum(from14, shift(from7, -1)) : null;
  return {
    last7,
    prior7,
    monthly7: (last7 / 7) * 30,
    wow: prior7 != null && prior7 > 0 ? last7 / prior7 - 1 : null,
    annual,
  };
}

export interface SpikeDriver {
  name: string;
  value: number;
  /** Median of the same name's daily value over the 14 days before. */
  usual: number;
}

/**
 * Which model (or key) made a day unusual: the one that rose most above ITS OWN usual level, not
 * simply the biggest one that day.
 */
export function spikeDriver(
  records: readonly UsageRecord[],
  date: string,
  measure: "cost" | "tokens",
  by: (r: UsageRecord) => string | null | undefined = (r) => r.model.trim(),
  window = 14,
): SpikeDriver | null {
  const from = shift(date, -window);
  const daily = new Map<string, Map<string, number>>();
  for (const r of records) {
    const name = by(r);
    if (!name || !r.date || r.date < from || r.date > date) continue;
    const days = daily.get(name) ?? new Map<string, number>();
    days.set(r.date, (days.get(r.date) ?? 0) + (r[measure] ?? 0));
    daily.set(name, days);
  }
  let best: SpikeDriver | null = null;
  for (const [name, days] of daily) {
    const prior = Array.from({ length: window }, (_, i) => days.get(shift(date, -(i + 1))) ?? 0);
    const sorted = [...prior].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const usual =
      sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
    const value = days.get(date) ?? 0;
    if (value - usual > 0 && (!best || value - usual > best.value - best.usual))
      best = { name, value, usual };
  }
  return best;
}
