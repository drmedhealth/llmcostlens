import type { Dataset } from "@/lib/data/normalize";

import { cappedSignedPct, pct, signedPct } from "./format";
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

/** Days of history (since the first day in the top 50) required before growth is estimated. */
export const MIN_HISTORY_DAYS = 28;
/** Days inside the top 50, out of the last GROWTH_DAYS, required before growth is estimated. */
export const MIN_DAYS_IN_TOP = 21;
/** Week-over-week ratios (both days observed) required for an estimate. */
export const MIN_RATIOS = 14;

/**
 * Why growth cannot be estimated for a series yet, or null when it can. A model that is new,
 * or flickers in and out of the top 50, has too few observed days: a launch would otherwise
 * read as a ratio of about ln(1e9) and a growth of millions of per cent.
 */
export function growthIneligibility(values: readonly number[], end: number): string | null {
  const first = values.findIndex((v) => v > 0);
  if (first < 0 || first > end) return "too new to estimate: no days in the top 50 yet";
  const history = end - first + 1;
  if (history < MIN_HISTORY_DAYS)
    return `too new to estimate: ${history} days of history (needs ${MIN_HISTORY_DAYS})`;
  let inTop = 0;
  for (let t = Math.max(0, end - GROWTH_DAYS + 1); t <= end; t++) if ((values[t] ?? 0) > 0) inTop++;
  if (inTop < MIN_DAYS_IN_TOP)
    return `too new to estimate: ${inTop} of the last ${GROWTH_DAYS} days in the top 50 (needs ${MIN_DAYS_IN_TOP})`;
  return null;
}

/**
 * Weekly growth rate with a 90% moving-block bootstrap band. Each day t in the last 28 days of
 * the window where the model was in the top 50 both on t and on t - 7 gives
 * r_t = ln(x_t / x_(t-7)), a week-over-week log ratio that cancels the weekday cycle. Days
 * outside the top 50 are censored (unknown), so a pair with a missing side is skipped. The mean
 * of r_t is the weekly log growth; blocks of 7 days are resampled 1,000 times with a generator
 * seeded by the model key, so the band is identical on every load. Null until the model has
 * 28 days of history, 21 of the last 28 days in the top 50 and at least 14 ratios.
 */
export function growthWithBand(
  values: readonly number[],
  end: number,
  seedKey: string,
  days = GROWTH_DAYS,
): GrowthEstimate | null {
  if (growthIneligibility(values, end) !== null) return null;
  const ratios: number[] = [];
  for (let t = Math.max(7, end - days + 1); t <= end; t++) {
    const now = values[t] ?? 0;
    const before = values[t - 7] ?? 0;
    if (now <= 0 || before <= 0) continue;
    ratios.push(Math.log(now) - Math.log(before));
  }
  if (ratios.length < MIN_RATIOS) return null;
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
  /** Why growth is not shown ("too new to estimate: ..."), when `growth` is null. */
  growthNote?: string | null;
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
    const growth = growthWithBand(values, w.end, model.key);
    return [
      {
        key: model.key,
        name: model.name,
        companyId: model.companyId,
        company: model.company,
        index,
        windowTokens: totals[index] ?? 0,
        share: (totals[index] ?? 0) / windowTotal,
        growth,
        growthNote: growth
          ? null
          : (growthIneligibility(values, w.end) ?? "too few paired days to estimate"),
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

const growthText = (g: GrowthEstimate) =>
  `${cappedSignedPct(g.weekly)} a week (90% band ${cappedSignedPct(g.lower)} to ${cappedSignedPct(g.upper)})`;

/**
 * Plain-language verdict, generated deterministically from the entries. Growth is only called
 * faster when the bootstrap bands do not overlap; otherwise the sentence says it is a tie. When
 * every model is shrinking, it says so rather than naming a "fastest grower". The price line
 * uses the same prompt/completion blend as the rest of the site (`promptShare`).
 */
export function verdict(entries: readonly CompareEntry[], promptShare = 0.8): string[] {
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
      const clear = bandsSeparate(fast.growth, next.growth);
      if (fast.growth.weekly < 0) {
        out.push(
          clear
            ? `All of these models are shrinking; ${fast.name} is shrinking least, at ${growthText(fast.growth)}, clearly less than ${next.name} (${cappedSignedPct(next.growth.weekly)}).`
            : `All of these models are shrinking; ${fast.name} is shrinking least (${cappedSignedPct(fast.growth.weekly)} a week), but its 90% band overlaps ${next.name}'s (${cappedSignedPct(next.growth.weekly)}), so the difference is too close to call.`,
        );
      } else {
        out.push(
          clear
            ? `${fast.name} is growing fastest at ${growthText(fast.growth)}, clearly ahead of ${next.name} (${cappedSignedPct(next.growth.weekly)}).`
            : `${fast.name} shows the highest weekly growth (${cappedSignedPct(fast.growth.weekly)}), but its 90% band overlaps ${next.name}'s (${cappedSignedPct(next.growth.weekly)}), so the growth race is too close to call.`,
        );
      }
    }
    const shrinking = withGrowth.filter((e) => e.growth.upper < 0);
    if (shrinking.length > 0)
      out.push(
        `${shrinking.map((e) => e.name).join(" and ")} ${shrinking.length > 1 ? "are" : "is"} shrinking: the whole 90% band is below zero.`,
      );
  } else {
    out.push("Not enough recent history to estimate growth for at least two of these models.");
  }
  const tooNew = entries.filter((e) => !e.growth);
  if (tooNew.length > 0)
    out.push(
      `${tooNew.map((e) => e.name).join(" and ")} ${tooNew.length > 1 ? "are" : "is"} too new to estimate growth: ${tooNew.length > 1 ? "each needs" : "it needs"} ${MIN_HISTORY_DAYS} days of history and ${MIN_DAYS_IN_TOP} of the last ${GROWTH_DAYS} days in the top 50.`,
    );
  const priced = entries.filter((e) => e.promptPrice != null && e.completionPrice != null);
  if (priced.length >= 2) {
    const p = Math.min(1, Math.max(0, promptShare));
    const blended = (e: CompareEntry) =>
      p * (e.promptPrice ?? 0) + (1 - p) * (e.completionPrice ?? 0);
    const cheap = [...priced].sort((a, b) => blended(a) - blended(b));
    const lo = cheap[0];
    const hi = cheap[cheap.length - 1];
    if (lo && hi && blended(lo) > 0 && lo.key !== hi.key)
      out.push(
        `At list price ${lo.name} is the cheapest; ${hi.name} costs ${(blended(hi) / blended(lo)).toFixed(1)}× as much per token (${Math.round(p * 100)}% prompt, ${Math.round((1 - p) * 100)}% completion blend).`,
      );
  }
  return out;
}
