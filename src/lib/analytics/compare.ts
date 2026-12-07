import type { Dataset } from "@/lib/data/normalize";

import { pct, signedPct } from "./format";
import { blockBootstrapMean, seedFrom } from "./resample";
import { sliceValues, type DayWindow } from "./series";
import { movingAverage, sum } from "./stats";

/** Head-to-head comparison of 2 to 4 models. Every number and every sentence comes from code. */
export const MIN_COMPARE = 2;
export const MAX_COMPARE = 4;
/** Days of week-over-week log ratios the growth rate is estimated from. */
export const GROWTH_DAYS = 28;
export const BOOTSTRAP_RESAMPLES = 1000;

/** Parses `?m=a,b,c`: trimmed, de-duplicated, at most four keys. */
export function parseModelParam(value: string | null | undefined): string[] {
  if (!value) return [];
  const out: string[] = [];
  for (const part of value.split(",")) {
    const key = part.trim();
    if (key && !out.includes(key)) out.push(key);
    if (out.length >= MAX_COMPARE) break;
  }
  return out;
}

/**
 * Growth indexed to the launch week: the 7-day average on each day since the model's first day
 * with traffic, divided by its first full 7-day average, times 100. Element k is day k after
 * the first full week. Null where the model had no traffic window yet.
 */
export function indexedGrowth(values: readonly number[]): number[] {
  const first = values.findIndex((v) => v > 0);
  if (first < 0) return [];
  const ma = movingAverage(values.slice(first), 7);
  const base = ma[6];
  if (base == null || base <= 0) return [];
  const out: number[] = [];
  for (let i = 6; i < ma.length; i++) out.push(((ma[i] ?? 0) / base) * 100);
  return out;
}

export interface GrowthEstimate {
  /** Weekly growth: exp(mean log WoW ratio) - 1. */
  weekly: number;
  lower: number;
  upper: number;
  /** Number of daily ratios used. */
  n: number;
}

/**
 * Weekly growth rate with a 90% moving-block bootstrap band. Each day t in the last 28 days of
 * the window gives r_t = ln((1 + x_t) / (1 + x_(t-7))), a week-over-week log ratio that cancels
 * the weekday cycle. The mean of r_t is the weekly log growth; blocks of 7 days are resampled
 * 1,000 times with a generator seeded by the model key, so the band is identical on every load.
 */
export function growthWithBand(
  values: readonly number[],
  end: number,
  seedKey: string,
  days = GROWTH_DAYS,
): GrowthEstimate | null {
  const ratios: number[] = [];
  for (let t = Math.max(7, end - days + 1); t <= end; t++) {
    const now = values[t] ?? 0;
    const before = values[t - 7] ?? 0;
    if (now <= 0 && before <= 0) continue;
    ratios.push(Math.log1p(now) - Math.log1p(before));
  }
  if (ratios.length < 7) return null;
  const boot = blockBootstrapMean(ratios, {
    block: 7,
    resamples: BOOTSTRAP_RESAMPLES,
    level: 0.9,
    seed: seedFrom(seedKey),
  });
  if (!boot) return null;
  return {
    weekly: Math.expm1(boot.estimate),
    lower: Math.expm1(boot.lower),
    upper: Math.expm1(boot.upper),
    n: ratios.length,
  };
}

export interface CompareEntry {
  key: string;
  name: string;
  companyId: string;
  company: string;
  index: number;
  windowTokens: number;
  share: number;
  growth: GrowthEstimate | null;
  /** Rank by tokens in the window among all models (1 = most). */
  rank: number | null;
  promptPrice: number | null;
  completionPrice: number | null;
}

export function compareEntries(
  ds: Dataset,
  indices: readonly number[],
  w: DayWindow,
): CompareEntry[] {
  const windowTotal = sum(sliceValues(ds.totals, w)) || 1;
  const totals = ds.models.map((m, i) => (m.isOther ? 0 : sum(sliceValues(ds.series[i] ?? [], w))));
  const order = totals
    .map((t, i) => ({ t, i }))
    .filter((x) => x.t > 0)
    .sort((a, b) => b.t - a.t);
  const rankOfIndex = new Map(order.map((x, r) => [x.i, r + 1]));
  return indices.flatMap((index) => {
    const model = ds.models[index];
    if (!model) return [];
    const values = ds.series[index] ?? [];
    return [
      {
        key: model.key,
        name: model.name,
        companyId: model.companyId,
        company: model.company,
        index,
        windowTokens: totals[index] ?? 0,
        share: (totals[index] ?? 0) / windowTotal,
        growth: growthWithBand(values, w.end, model.key),
        rank: rankOfIndex.get(index) ?? null,
        promptPrice: model.promptPrice,
        completionPrice: model.completionPrice,
      },
    ];
  });
}

/** Two growth bands are distinguishable only when their 90% intervals do not overlap. */
export function bandsSeparate(a: GrowthEstimate, b: GrowthEstimate): boolean {
  return a.lower > b.upper || b.lower > a.upper;
}

/**
 * Plain-language verdict, generated deterministically from the entries. Growth is only called
 * faster when the bootstrap bands do not overlap; otherwise the sentence says it is a tie.
 */
export function verdict(entries: readonly CompareEntry[]): string[] {
  if (entries.length < MIN_COMPARE) return ["Pick at least two models to compare."];
  const out: string[] = [];
  const byVolume = [...entries].sort((a, b) => b.windowTokens - a.windowTokens);
  const lead = byVolume[0];
  const second = byVolume[1];
  if (lead && second) {
    const ratio = second.windowTokens > 0 ? lead.windowTokens / second.windowTokens : null;
    const gap =
      ratio === null
        ? ""
        : ratio >= 2
          ? `${ratio.toFixed(1)}× the volume of ${second.name}`
          : `${signedPct(ratio - 1)} more than ${second.name}`;
    out.push(
      ratio === null
        ? `${lead.name} carries all the tokens in this group; ${second.name} has none in the window.`
        : `${lead.name} carries the most tokens in the window (${pct(lead.share, 2)} of all tokens), ${gap}.`,
    );
  }
  const withGrowth = entries.filter((e): e is CompareEntry & { growth: GrowthEstimate } =>
    Boolean(e.growth),
  );
  if (withGrowth.length >= 2) {
    const sorted = [...withGrowth].sort((a, b) => b.growth.weekly - a.growth.weekly);
    const fast = sorted[0];
    const next = sorted[1];
    if (fast && next) {
      out.push(
        bandsSeparate(fast.growth, next.growth)
          ? `${fast.name} is growing fastest at ${signedPct(fast.growth.weekly)} a week (90% band ${signedPct(fast.growth.lower)} to ${signedPct(fast.growth.upper)}), clearly ahead of ${next.name} (${signedPct(next.growth.weekly)}).`
          : `${fast.name} shows the highest weekly growth (${signedPct(fast.growth.weekly)}), but its 90% band overlaps ${next.name}'s (${signedPct(next.growth.weekly)}), so the growth race is too close to call.`,
      );
    }
    const shrinking = withGrowth.filter((e) => e.growth.upper < 0);
    if (shrinking.length > 0)
      out.push(
        `${shrinking.map((e) => e.name).join(" and ")} ${shrinking.length > 1 ? "are" : "is"} shrinking: the whole 90% band is below zero.`,
      );
  } else {
    out.push("Not enough recent history to estimate growth for at least two of these models.");
  }
  const priced = entries.filter((e) => e.promptPrice != null && e.completionPrice != null);
  if (priced.length >= 2) {
    const blended = (e: CompareEntry) =>
      0.8 * (e.promptPrice ?? 0) + 0.2 * (e.completionPrice ?? 0);
    const cheap = [...priced].sort((a, b) => blended(a) - blended(b));
    const lo = cheap[0];
    const hi = cheap[cheap.length - 1];
    if (lo && hi && blended(lo) > 0 && lo.key !== hi.key)
      out.push(
        `At list price ${lo.name} is the cheapest, ${(blended(hi) / blended(lo)).toFixed(1)}× cheaper per token than ${hi.name} (80% prompt, 20% completion blend).`,
      );
  }
  return out;
}
