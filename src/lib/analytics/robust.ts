import { median } from "./stats";

/**
 * Robust statistics: medians and the median absolute deviation (MAD) resist the outliers they
 * are used to find, unlike the mean and standard deviation. Pure functions, unit-tested.
 */

/** Scales the MAD so it estimates the standard deviation of normally distributed data. */
export const MAD_SCALE = 1.4826;
/** Iglewicz and Hoaglin's cut-off for the robust (modified) z-score. */
export const ANOMALY_Z = 3.5;
/** Trailing window for the rolling median and MAD, in days. */
export const ANOMALY_WINDOW = 28;

/** Median absolute deviation from the median (unscaled). */
export function mad(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const m = median(values);
  return median(values.map((v) => Math.abs(v - m)));
}

/**
 * Robust z-score of `x` against a reference sample: (x - median) / (1.4826 * MAD). Null when
 * the MAD is zero (a flat reference has no scale, so nothing can be called unusual).
 */
export function robustZ(x: number, reference: readonly number[]): number | null {
  const scale = MAD_SCALE * mad(reference);
  if (!(scale > 0)) return null;
  return (x - median(reference)) / scale;
}

/** ln(1 + v): log tokens with zero days kept finite. */
export function log1p(values: readonly number[]): number[] {
  return values.map((v) => Math.log1p(Math.max(0, v)));
}

export interface Anomaly {
  /** Index into the input series. */
  index: number;
  value: number;
  /** Rolling median of the log series over the trailing window (the expected level). */
  expected: number;
  z: number;
  direction: "spike" | "drop";
}

/**
 * Point anomalies in a daily series. Each observed day's ln(1 + tokens) is compared with the
 * median and MAD of the observed days among the `window` days before it (the day itself is
 * excluded, so a spike cannot hide itself). |z| > 3.5 is flagged.
 *
 * Days with 0 or null are censored, not zero: in OpenRouter's rankings a model outside the daily
 * top 50 has no row, so its usage is unknown (below the cut-off). Censored days are never tested
 * and never enter a reference window. A day is tested only when at least half of its reference
 * window was observed.
 */
export function detectAnomalies(
  values: readonly (number | null)[],
  window = ANOMALY_WINDOW,
  threshold = ANOMALY_Z,
): Anomaly[] {
  const observed = values.map((v) => v != null && Number.isFinite(v) && v > 0);
  const logs = values.map((v, i) => (observed[i] ? Math.log1p(v ?? 0) : 0));
  const out: Anomaly[] = [];
  for (let i = window; i < values.length; i++) {
    if (!observed[i]) continue;
    const reference: number[] = [];
    for (let j = i - window; j < i; j++) if (observed[j]) reference.push(logs[j] ?? 0);
    if (reference.length < window / 2) continue;
    const z = robustZ(logs[i] ?? 0, reference);
    if (z === null || Math.abs(z) <= threshold) continue;
    out.push({
      index: i,
      value: values[i] ?? 0,
      expected: Math.expm1(median(reference)),
      z,
      direction: z > 0 ? "spike" : "drop",
    });
  }
  return out;
}

/** Days a series left the daily top 50: in it the day before, absent (0 or null) on the day. */
export function topExits(values: readonly (number | null)[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const before = values[i - 1] ?? 0;
    const now = values[i] ?? 0;
    if (before > 0 && !(now > 0)) out.push(i);
  }
  return out;
}
