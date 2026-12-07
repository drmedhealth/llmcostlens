import { MAD_SCALE, mad } from "./robust";

/**
 * Changepoints in the TREND of a log series: segmented linear regression (each regime has its
 * own level and growth rate), fitted exactly by dynamic programming (optimal partitioning,
 * Jackson et al. 2005) and chosen by a BIC penalty.
 *
 * Model: y_t = a_s + b_s * t + e_t within regime s, e_t ~ N(0, sigma^2). -2 log L = SSE / sigma^2
 * (+ constant), and every changepoint adds three parameters (its location, a level and a slope),
 * so a model with k changepoints scores SSE_k / sigma^2 + 3 k ln(n), and the lowest score wins.
 *
 * sigma comes from the residuals of the most flexible fit (MAX_CHANGEPOINTS), robustly
 * (1.4826 x MAD), corrected for the parameters used and inflated by sqrt((1 + rho) / (1 - rho))
 * for positive lag-1 autocorrelation rho of those residuals (weekday cycles, slow wiggles), so
 * correlated noise is not mistaken for regimes. A smooth exponential (a straight line in logs)
 * therefore has no changepoints; a jump in level or a change in growth rate does.
 *
 * Missing days (null: outside the daily top 50) are left out of the fit, not treated as zero.
 */

export interface Segment {
  /** Inclusive start index into the input series. */
  start: number;
  /** Inclusive end index. */
  end: number;
  /** Mean of the observed (log) values in the segment. */
  mean: number;
  /** Fitted (log) value at `start`. */
  intercept: number;
  /** Fitted change per day (log units: 0.01 is about +1% a day). */
  slope: number;
  /** Observed days in the segment. */
  n: number;
}

export interface ChangepointResult {
  /** Indices where a new regime starts (sorted). */
  changepoints: number[];
  segments: Segment[];
  sigma: number;
  /** Penalty per changepoint in squared-error units: 3 ln(n) sigma^2. */
  penalty: number;
}

export const MIN_SEGMENT = 14;
export const MAX_CHANGEPOINTS = 6;
/** Parameters added by one changepoint: location, level and slope. */
const PARAMS_PER_CHANGE = 3;

interface Prefix {
  n: number[];
  t: number[];
  tt: number[];
  y: number[];
  yy: number[];
  ty: number[];
}

function prefixSums(values: readonly (number | null)[]): Prefix {
  const p: Prefix = { n: [0], t: [0], tt: [0], y: [0], yy: [0], ty: [0] };
  const last = (a: number[]) => a[a.length - 1] ?? 0;
  values.forEach((v, i) => {
    const ok = v != null && Number.isFinite(v);
    const y = ok ? (v ?? 0) : 0;
    const w = ok ? 1 : 0;
    p.n.push(last(p.n) + w);
    p.t.push(last(p.t) + w * i);
    p.tt.push(last(p.tt) + w * i * i);
    p.y.push(last(p.y) + w * y);
    p.yy.push(last(p.yy) + w * y * y);
    p.ty.push(last(p.ty) + w * i * y);
  });
  return p;
}

interface Fit {
  n: number;
  sse: number;
  slope: number;
  /** Fitted value at index 0 of the series (absolute). */
  a: number;
  mean: number;
}

/** Least-squares line over the observed points of [a, b). */
function fitRange(p: Prefix, a: number, b: number): Fit {
  const d = (arr: number[]) => (arr[b] ?? 0) - (arr[a] ?? 0);
  const n = d(p.n);
  if (n === 0) return { n, sse: 0, slope: 0, a: 0, mean: 0 };
  const st = d(p.t);
  const sy = d(p.y);
  const sxx = d(p.tt) - (st * st) / n;
  const sxy = d(p.ty) - (st * sy) / n;
  const syy = d(p.yy) - (sy * sy) / n;
  const slope = sxx > 1e-12 ? sxy / sxx : 0;
  const sse = Math.max(0, sxx > 1e-12 ? syy - slope * sxy : syy);
  const mean = sy / n;
  return { n, sse, slope, a: mean - slope * (st / n), mean };
}

interface Partition {
  sse: number;
  /** Changepoint indices (starts of regimes 2..k+1). */
  bounds: number[];
}

/**
 * Exact best segmentations with 0..maxChangepoints changepoints: for each k the minimal SSE and
 * its boundaries, or null when no valid k-segmentation exists.
 */
function optimalPartitions(
  p: Prefix,
  len: number,
  minSegment: number,
  minObserved: number,
  maxChangepoints: number,
): (Partition | null)[] {
  const valid = (a: number, b: number) =>
    b - a >= minSegment && (p.n[b] ?? 0) - (p.n[a] ?? 0) >= minObserved;
  const cost = (a: number, b: number) => fitRange(p, a, b).sse;
  // best[k][j]: minimal SSE of [0, j) in k + 1 segments; from[k][j]: start of the last one.
  const best: number[][] = [];
  const from: number[][] = [];
  const first = new Array<number>(len + 1).fill(Number.POSITIVE_INFINITY);
  for (let j = 1; j <= len; j++) if (valid(0, j)) first[j] = cost(0, j);
  best.push(first);
  from.push(new Array<number>(len + 1).fill(0));
  for (let k = 1; k <= maxChangepoints; k++) {
    const prev = best[k - 1] ?? [];
    const row = new Array<number>(len + 1).fill(Number.POSITIVE_INFINITY);
    const arg = new Array<number>(len + 1).fill(-1);
    for (let j = (k + 1) * minSegment; j <= len; j++) {
      for (let i = k * minSegment; i <= j - minSegment; i++) {
        const base = prev[i] ?? Number.POSITIVE_INFINITY;
        if (!Number.isFinite(base) || !valid(i, j)) continue;
        const total = base + cost(i, j);
        if (total < (row[j] ?? Number.POSITIVE_INFINITY)) {
          row[j] = total;
          arg[j] = i;
        }
      }
    }
    best.push(row);
    from.push(arg);
  }
  return best.map((row, k) => {
    const sse = row[len] ?? Number.POSITIVE_INFINITY;
    if (!Number.isFinite(sse)) return null;
    const bounds: number[] = [];
    let j = len;
    for (let kk = k; kk > 0; kk--) {
      const i = from[kk]?.[j] ?? -1;
      if (i < 0) return null;
      bounds.unshift(i);
      j = i;
    }
    return { sse, bounds };
  });
}

function residuals(
  p: Prefix,
  values: readonly (number | null)[],
  bounds: readonly number[],
): (number | null)[] {
  const edges = [0, ...bounds, values.length];
  const out = new Array<number | null>(values.length).fill(null);
  for (let s = 0; s + 1 < edges.length; s++) {
    const a = edges[s] ?? 0;
    const b = edges[s + 1] ?? 0;
    const f = fitRange(p, a, b);
    for (let i = a; i < b; i++) {
      const v = values[i];
      if (v != null && Number.isFinite(v)) out[i] = v - (f.a + f.slope * i);
    }
  }
  return out;
}

/** Lag-1 autocorrelation of consecutive observed residuals (0 when undefined). */
function lag1(res: readonly (number | null)[]): number {
  const obs = res.filter((r): r is number => r != null);
  if (obs.length < 3) return 0;
  const m = obs.reduce((s, v) => s + v, 0) / obs.length;
  let num = 0;
  let den = 0;
  for (const r of obs) den += (r - m) ** 2;
  for (let i = 1; i < res.length; i++) {
    const a = res[i - 1];
    const b = res[i];
    if (a != null && b != null) num += (a - m) * (b - m);
  }
  return den > 0 ? num / den : 0;
}

/**
 * Robust noise scale for the trend model: MAD of the residuals of a fit with the given
 * changepoints, corrected for the parameters it used, inflated for positive lag-1
 * autocorrelation.
 */
export function residualSigma(
  values: readonly (number | null)[],
  bounds: readonly number[],
  params: number,
): number {
  const res = residuals(prefixSums(values), values, bounds);
  const obs = res.filter((r): r is number => r != null);
  if (obs.length <= params + 1) return 0;
  const rho = Math.min(0.8, Math.max(0, lag1(res)));
  const raw = MAD_SCALE * mad(obs) * Math.sqrt(obs.length / (obs.length - params));
  return raw * Math.sqrt((1 + rho) / (1 - rho));
}

/**
 * Segmented linear regression of `values` (already on the scale to segment, e.g. log tokens;
 * null = missing). Options: a known `sigma` (tests), the minimum regime length and the maximum
 * number of changepoints.
 */
export function segmentTrend(
  values: readonly (number | null)[],
  options: { sigma?: number; minSegment?: number; maxChangepoints?: number } = {},
): ChangepointResult {
  const len = values.length;
  const minSegment = options.minSegment ?? MIN_SEGMENT;
  const maxCp = Math.max(0, options.maxChangepoints ?? MAX_CHANGEPOINTS);
  const minObserved = Math.max(3, Math.ceil(minSegment / 2));
  const p = prefixSums(values);
  const nObs = p.n[len] ?? 0;
  const parts = optimalPartitions(p, len, minSegment, minObserved, maxCp);
  let flexible = 0;
  parts.forEach((part, k) => {
    if (part) flexible = k;
  });
  const sigma =
    options.sigma ??
    residualSigma(values, parts[flexible]?.bounds ?? [], 2 + PARAMS_PER_CHANGE * flexible);
  const perChange = PARAMS_PER_CHANGE * Math.log(Math.max(2, nObs));
  let chosen = 0;
  if (sigma > 0) {
    let bestScore = Number.POSITIVE_INFINITY;
    parts.forEach((part, k) => {
      if (!part) return;
      const score = part.sse / (sigma * sigma) + perChange * k;
      if (score < bestScore - 1e-9) {
        bestScore = score;
        chosen = k;
      }
    });
  }
  const changepoints = [...(parts[chosen]?.bounds ?? [])];
  const edges = [0, ...changepoints, len];
  const segments: Segment[] = [];
  for (let s = 0; s + 1 < edges.length; s++) {
    const a = edges[s] ?? 0;
    const b = edges[s + 1] ?? 0;
    const f = fitRange(p, a, b);
    segments.push({
      start: a,
      end: b - 1,
      mean: f.mean,
      intercept: f.a + f.slope * a,
      slope: f.slope,
      n: f.n,
    });
  }
  return { changepoints, segments, sigma, penalty: perChange * sigma * sigma };
}

/**
 * Regimes of a daily token series: segmented trend of ln(tokens) from the first day with
 * traffic, with days outside the top 50 (0) treated as missing. Indices in the result refer to
 * the full input series.
 */
export function tokenRegimes(values: readonly number[]): ChangepointResult {
  const first = Math.max(
    0,
    values.findIndex((v) => v > 0),
  );
  const logs = values.slice(first).map((v) => (v > 0 ? Math.log(v) : null));
  const result = segmentTrend(logs);
  return {
    ...result,
    changepoints: result.changepoints.map((c) => c + first),
    segments: result.segments.map((s) => ({ ...s, start: s.start + first, end: s.end + first })),
  };
}
