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
 * Point anomalies in a daily series. Each day's ln(1 + tokens) is compared with the median and
 * MAD of the `window` days before it (the day itself is excluded, so a spike cannot hide itself).
 * |z| > 3.5 is flagged. Days before the first non-zero day are skipped, as are days whose
 * reference window is mostly empty (fewer than half the days with traffic).
 */
export function detectAnomalies(
  values: readonly number[],
  window = ANOMALY_WINDOW,
  threshold = ANOMALY_Z,
): Anomaly[] {
  const logs = log1p(values);
  const first = values.findIndex((v) => v > 0);
  if (first < 0) return [];
  const out: Anomaly[] = [];
  for (let i = first + window; i < values.length; i++) {
    const reference = logs.slice(i - window, i);
    const active = values.slice(i - window, i).filter((v) => v > 0).length;
    if (active < window / 2) continue;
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
