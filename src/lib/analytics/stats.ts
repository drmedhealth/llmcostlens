/**
 * Small, deterministic statistics used across the dashboard. Pure functions, no I/O, every one
 * unit-tested. Numbers shown in the UI come from here, never from an AI model.
 */

export function sum(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

export function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : sum(values) / values.length;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** Trailing moving average; the first `window - 1` points are null (not enough history). */
export function movingAverage(values: readonly number[], window = 7): (number | null)[] {
  const out: (number | null)[] = [];
  let running = 0;
  for (let i = 0; i < values.length; i++) {
    running += values[i] ?? 0;
    if (i >= window) running -= values[i - window] ?? 0;
    out.push(i >= window - 1 ? running / window : null);
  }
  return out;
}

/** Relative change from `before` to `after`; null when `before` is 0 (undefined growth). */
export function pctChange(before: number, after: number): number | null {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before === 0) return null;
  return (after - before) / before;
}

/**
 * Compares the last `period` days with the `period` days before them (WoW: 7, MoM: 30).
 * Using sums over whole periods removes the weekday cycle that day-over-day comparisons show.
 */
export function periodChange(
  values: readonly number[],
  period: number,
  endIndex = values.length - 1,
): number | null {
  const end = endIndex + 1;
  if (end - 2 * period < 0) return null;
  const current = sum(values.slice(end - period, end));
  const previous = sum(values.slice(end - 2 * period, end - period));
  return pctChange(previous, current);
}

/** Herfindahl-Hirschman Index on 0-10,000 from raw volumes (shares in percent, squared). */
export function hhi(volumes: readonly number[]): number {
  const total = sum(volumes);
  if (total <= 0) return 0;
  let index = 0;
  for (const v of volumes) {
    const share = (v / total) * 100;
    index += share * share;
  }
  return index;
}

/** US DOJ/FTC 2023 merger-guideline bands, used only as reading aids. */
export function hhiBand(
  value: number,
): "unconcentrated" | "moderately concentrated" | "highly concentrated" {
  if (value > 1800) return "highly concentrated";
  if (value >= 1000) return "moderately concentrated";
  return "unconcentrated";
}

/** Rank (1 = largest) for each key; ties share the better rank. Zero values are unranked. */
export function rankOf(values: ReadonlyMap<string, number>): Map<string, number> {
  const entries = [...values.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const ranks = new Map<string, number>();
  let rank = 0;
  let previous = Number.NaN;
  entries.forEach(([key, value], index) => {
    if (value !== previous) rank = index + 1;
    previous = value;
    ranks.set(key, rank);
  });
  return ranks;
}

/** Positive = moved up the table. Null when the key was unranked before (a new entry). */
export function rankDelta(before: number | undefined, after: number | undefined): number | null {
  if (before === undefined || after === undefined) return null;
  return before - after;
}

// ---------- Quantiles (for prediction intervals) ----------

/** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
export function normalQuantile(p: number): number {
  if (p <= 0 || p >= 1) throw new RangeError("p must be in (0, 1)");
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972,
    -13.28068155288572,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734,
    4.374664141464968, 2.938163982698783,
  ];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const [a0, a1, a2, a3, a4, a5] = a as [number, number, number, number, number, number];
  const [b0, b1, b2, b3, b4] = b as [number, number, number, number, number];
  const [c0, c1, c2, c3, c4, c5] = c as [number, number, number, number, number, number];
  const [d0, d1, d2, d3] = d as [number, number, number, number];
  const low = 0.02425;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
      ((((d0 * q + d1) * q + d2) * q + d3) * q + 1)
    );
  }
  if (p > 1 - low) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return (
      -(((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
      ((((d0 * q + d1) * q + d2) * q + d3) * q + 1)
    );
  }
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a0 * r + a1) * r + a2) * r + a3) * r + a4) * r + a5) * q) /
    (((((b0 * r + b1) * r + b2) * r + b3) * r + b4) * r + 1)
  );
}

/** Student-t CDF for 3 degrees of freedom (closed form). */
function tCdf3(t: number): number {
  const s = Math.sqrt(3);
  return 0.5 + (t / (s * (1 + (t * t) / 3)) + Math.atan(t / s)) / Math.PI;
}

/**
 * Student-t quantile. Exact closed forms for 1, 2 and 4 degrees of freedom, Newton's method on
 * the closed-form CDF for 3, and the Cornish-Fisher expansion from 5 up (accurate to ~1e-3).
 */
export function tQuantile(p: number, df: number): number {
  const z = normalQuantile(p);
  if (!Number.isFinite(df) || df > 1e6) return z;
  const k = Math.round(df);
  if (k === df && k >= 1 && k <= 4) {
    if (k === 1) return Math.tan(Math.PI * (p - 0.5));
    if (k === 2) return (2 * p - 1) / Math.sqrt(2 * p * (1 - p));
    if (k === 4) {
      const alpha = 4 * p * (1 - p);
      const q = Math.cos(Math.acos(Math.sqrt(alpha)) / 3) / Math.sqrt(alpha);
      return Math.sign(p - 0.5) * 2 * Math.sqrt(q - 1);
    }
    let t = z;
    for (let i = 0; i < 50; i++) {
      const pdf = (6 * Math.sqrt(3)) / (Math.PI * (3 + t * t) ** 2);
      const step = (tCdf3(t) - p) / pdf;
      t -= step;
      if (Math.abs(step) < 1e-12) break;
    }
    return t;
  }
  const z3 = z ** 3;
  const z5 = z ** 5;
  const z7 = z ** 7;
  return (
    z +
    (z3 + z) / (4 * df) +
    (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2) +
    (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3)
  );
}

// ---------- Log-linear trend ----------

export interface LogLinearFit {
  /** ln(y) = intercept + slope * t, t in days from the first point of the fit. */
  intercept: number;
  slope: number;
  /** Residual standard error in log space. */
  sigma: number;
  n: number;
  tMean: number;
  sxx: number;
  /** Coefficient of determination in log space. */
  r2: number;
}

/**
 * Ordinary least squares on ln(y) against time. Non-positive values are skipped (log is
 * undefined). Returns null with fewer than 4 usable points.
 */
export function fitLogLinear(values: readonly number[]): LogLinearFit | null {
  const ts: number[] = [];
  const ys: number[] = [];
  values.forEach((v, t) => {
    if (v > 0 && Number.isFinite(v)) {
      ts.push(t);
      ys.push(Math.log(v));
    }
  });
  const n = ts.length;
  if (n < 4) return null;
  const tMean = mean(ts);
  const yMean = mean(ys);
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dt = (ts[i] ?? 0) - tMean;
    const dy = (ys[i] ?? 0) - yMean;
    sxx += dt * dt;
    sxy += dt * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = yMean - slope * tMean;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const r = (ys[i] ?? 0) - (intercept + slope * (ts[i] ?? 0));
    sse += r * r;
  }
  const sigma = Math.sqrt(sse / (n - 2));
  return { intercept, slope, sigma, n, tMean, sxx, r2: syy === 0 ? 1 : 1 - sse / syy };
}

export interface ForecastPoint {
  /** Days after the last fitted point (1 = tomorrow). */
  step: number;
  mean: number;
  lower: number;
  upper: number;
}

/**
 * Naive trend extrapolation with a prediction band (default 80%). The band covers parameter
 * uncertainty and residual noise under the log-linear model; it says nothing about launches,
 * outages or price changes. Label it "naive trend extrapolation, not a prediction".
 */
export function forecastLogLinear(
  fit: LogLinearFit,
  lastT: number,
  horizon = 14,
  level = 0.8,
): ForecastPoint[] {
  const q = tQuantile(1 - (1 - level) / 2, Math.max(1, fit.n - 2));
  const out: ForecastPoint[] = [];
  for (let step = 1; step <= horizon; step++) {
    const t = lastT + step;
    const logMean = fit.intercept + fit.slope * t;
    const se = fit.sigma * Math.sqrt(1 + 1 / fit.n + (t - fit.tMean) ** 2 / fit.sxx);
    out.push({
      step,
      mean: Math.exp(logMean),
      lower: Math.exp(logMean - q * se),
      upper: Math.exp(logMean + q * se),
    });
  }
  return out;
}

/** Daily log slope as weekly growth (e.g. 0.12 = +12% a week). */
export function weeklyGrowth(slope: number): number {
  return Math.exp(7 * slope) - 1;
}

/** Days for a quantity growing at `slope` (log/day) to double; null if not growing. */
export function doublingDays(slope: number): number | null {
  return slope > 0 ? Math.LN2 / slope : null;
}
