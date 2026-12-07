import { MAD_SCALE, log1p, mad } from "./robust";

/**
 * Changepoint detection by binary segmentation (Scott and Knott 1974; Killick and Eckley 2014)
 * for shifts in the mean of a log series, with a BIC penalty.
 *
 * Model: y_t = mu_segment + e_t, e_t ~ N(0, sigma^2). A segment's cost is its sum of squared
 * deviations from its own mean, so -2 log L = SSE / sigma^2 (+ constant). A split adds two
 * parameters (its location and a new mean), so BIC accepts it only when the drop in SSE exceeds
 * 2 * ln(n) * sigma^2. sigma is estimated robustly from first differences
 * (1.4826 * MAD(diff) / sqrt 2), which a level shift barely moves.
 */

export interface Segment {
  /** Inclusive start index into the input series. */
  start: number;
  /** Inclusive end index. */
  end: number;
  /** Mean of the (log) series in the segment. */
  mean: number;
}

export interface ChangepointResult {
  /** Indices where a new regime starts (sorted). */
  changepoints: number[];
  segments: Segment[];
  sigma: number;
  penalty: number;
}

export const MIN_SEGMENT = 7;
export const MAX_CHANGEPOINTS = 8;

function prefix(values: readonly number[]): { s: number[]; s2: number[] } {
  const s = [0];
  const s2 = [0];
  for (const v of values) {
    s.push((s[s.length - 1] ?? 0) + v);
    s2.push((s2[s2.length - 1] ?? 0) + v * v);
  }
  return { s, s2 };
}

/** Sum of squared deviations from the mean over [a, b). */
function costOf(p: { s: number[]; s2: number[] }, a: number, b: number): number {
  const n = b - a;
  if (n <= 0) return 0;
  const sum = (p.s[b] ?? 0) - (p.s[a] ?? 0);
  const sum2 = (p.s2[b] ?? 0) - (p.s2[a] ?? 0);
  return Math.max(0, sum2 - (sum * sum) / n);
}

/** Robust noise scale from first differences; falls back to the standard deviation. */
export function noiseSigma(values: readonly number[]): number {
  const diffs: number[] = [];
  for (let i = 1; i < values.length; i++) diffs.push((values[i] ?? 0) - (values[i - 1] ?? 0));
  const robust = (MAD_SCALE * mad(diffs)) / Math.SQRT2;
  if (robust > 0) return robust;
  const n = values.length;
  if (n < 2) return 0;
  const m = values.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1));
}

/**
 * Binary segmentation of `values` (already on the scale to segment, e.g. log tokens).
 * Options: a known `sigma` (tests), the minimum segment length and the maximum number of
 * changepoints.
 */
export function binarySegmentation(
  values: readonly number[],
  options: { sigma?: number; minSegment?: number; maxChangepoints?: number } = {},
): ChangepointResult {
  const n = values.length;
  const minSegment = options.minSegment ?? MIN_SEGMENT;
  const maxCp = options.maxChangepoints ?? MAX_CHANGEPOINTS;
  const sigma = options.sigma ?? noiseSigma(values);
  const penalty = 2 * Math.log(Math.max(2, n)) * sigma * sigma;
  const p = prefix(values);
  const changepoints: number[] = [];

  if (sigma > 0 && n >= 2 * minSegment) {
    // Repeatedly split the segment with the largest admissible gain (best-first), so the
    // strongest shifts are found first when maxChangepoints caps the search.
    const pending: [number, number][] = [[0, n]];
    while (changepoints.length < maxCp) {
      let best: { gain: number; tau: number; seg: number } | null = null;
      pending.forEach(([a, b], seg) => {
        const whole = costOf(p, a, b);
        for (let tau = a + minSegment; tau <= b - minSegment; tau++) {
          const gain = whole - costOf(p, a, tau) - costOf(p, tau, b);
          if (!best || gain > best.gain) best = { gain, tau, seg };
        }
      });
      const chosen = best as { gain: number; tau: number; seg: number } | null;
      if (!chosen || chosen.gain <= penalty) break;
      const [a, b] = pending[chosen.seg] ?? [0, 0];
      pending.splice(chosen.seg, 1, [a, chosen.tau], [chosen.tau, b]);
      changepoints.push(chosen.tau);
    }
  }
  changepoints.sort((a, b) => a - b);
  const bounds = [0, ...changepoints, n];
  const segments: Segment[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const a = bounds[i] ?? 0;
    const b = bounds[i + 1] ?? 0;
    segments.push({ start: a, end: b - 1, mean: ((p.s[b] ?? 0) - (p.s[a] ?? 0)) / (b - a || 1) });
  }
  return { changepoints, segments, sigma, penalty };
}

/**
 * Regimes of a daily token series: binary segmentation of ln(1 + tokens) from the first day
 * with traffic. Indices in the result refer to the full input series.
 */
export function tokenRegimes(values: readonly number[]): ChangepointResult {
  const first = Math.max(
    0,
    values.findIndex((v) => v > 0),
  );
  const result = binarySegmentation(log1p(values.slice(first)));
  return {
    ...result,
    changepoints: result.changepoints.map((c) => c + first),
    segments: result.segments.map((s) => ({ ...s, start: s.start + first, end: s.end + first })),
  };
}
