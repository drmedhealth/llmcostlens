import { mean } from "./stats";

/**
 * Seeded resampling and rank statistics. Every random draw comes from a seeded generator, so
 * the same data always gives the same band (numbers are reproducible, as everywhere on the site).
 */

/** mulberry32: a small, fast, well-mixed 32-bit PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit seed from a string (FNV-1a), so each model gets its own fixed stream. */
export function seedFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Linear-interpolated quantile (type 7, as R and NumPy default) of unsorted values. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? 0;
  return a + (b - a) * (pos - lo);
}

/**
 * Moving-block bootstrap of the mean (Kunsch 1989). Blocks of `block` consecutive values are
 * drawn with replacement until the resample is as long as the data, which keeps the short-range
 * dependence of daily data that an i.i.d. bootstrap would break. Returns the percentile interval.
 */
export function blockBootstrapMean(
  values: readonly number[],
  options: { block?: number; resamples?: number; level?: number; seed?: number } = {},
): { estimate: number; lower: number; upper: number } | null {
  const n = values.length;
  if (n < 2) return null;
  const block = Math.max(1, Math.min(options.block ?? 7, n));
  const resamples = options.resamples ?? 1000;
  const level = options.level ?? 0.9;
  const rand = mulberry32(options.seed ?? 1);
  const starts = n - block + 1;
  const means: number[] = [];
  for (let r = 0; r < resamples; r++) {
    let total = 0;
    let count = 0;
    while (count < n) {
      const s = Math.floor(rand() * starts);
      for (let j = 0; j < block && count < n; j++, count++) total += values[s + j] ?? 0;
    }
    means.push(total / n);
  }
  const alpha = (1 - level) / 2;
  return {
    estimate: mean(values),
    lower: quantile(means, alpha),
    upper: quantile(means, 1 - alpha),
  };
}

/** Average ranks (1 = smallest), ties share the mean of the ranks they span. */
export function averageRanks(values: readonly number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length).fill(0);
  let k = 0;
  while (k < order.length) {
    let j = k;
    while (j + 1 < order.length && order[j + 1]?.v === order[k]?.v) j++;
    const avg = (k + j) / 2 + 1;
    for (let t = k; t <= j; t++) ranks[order[t]?.i ?? 0] = avg;
    k = j + 1;
  }
  return ranks;
}

/** Pearson correlation; null with fewer than 3 pairs or zero variance. */
export function pearson(xs: readonly number[], ys: readonly number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? 0) - mx;
    const dy = (ys[i] ?? 0) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

/** Spearman's rank correlation: Pearson on average ranks (handles ties). */
export function spearman(xs: readonly number[], ys: readonly number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  return pearson(averageRanks(xs.slice(0, n)), averageRanks(ys.slice(0, n)));
}
