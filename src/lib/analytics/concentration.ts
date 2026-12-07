import { hhi, sum } from "./stats";

/**
 * Concentration measures over a set of volumes (one per company). Each reads differently:
 * HHI weights big shares heavily, top-k share is the plain "how much do the leaders hold", and
 * the Gini coefficient measures inequality across everyone who has any volume.
 */

/** Share of the total held by the `k` largest values (0..1). */
export function topShare(volumes: readonly number[], k: number): number {
  const total = sum(volumes);
  if (total <= 0) return 0;
  const top = [...volumes].sort((a, b) => b - a).slice(0, k);
  return sum(top) / total;
}

/**
 * Gini coefficient of non-negative volumes, 0 (all equal) to (n - 1) / n (one holds all):
 * G = sum_i sum_j |x_i - x_j| / (2 n^2 mean), computed in O(n log n) from the sorted values as
 * G = (2 sum_i i x_(i)) / (n sum x) - (n + 1) / n, with i = 1..n ascending.
 * Zero volumes are excluded (a company with no traffic that day is not in the market).
 */
export function gini(volumes: readonly number[]): number {
  const xs = volumes.filter((v) => v > 0).sort((a, b) => a - b);
  const n = xs.length;
  const total = sum(xs);
  if (n === 0 || total <= 0) return 0;
  let weighted = 0;
  xs.forEach((x, i) => {
    weighted += (i + 1) * x;
  });
  return (2 * weighted) / (n * total) - (n + 1) / n;
}

export interface ConcentrationPoint {
  hhi: number;
  top1: number;
  top3: number;
  gini: number;
  /** Groups with any volume that day. */
  n: number;
}

/** Concentration on one day from per-group volumes. */
export function concentration(volumes: readonly number[]): ConcentrationPoint {
  return {
    hhi: hhi(volumes),
    top1: topShare(volumes, 1),
    top3: topShare(volumes, 3),
    gini: gini(volumes),
    n: volumes.filter((v) => v > 0).length,
  };
}

/** Concentration for each day, from group series aligned on the same dates. */
export function concentrationSeries(
  groups: readonly { values: readonly number[] }[],
  length: number,
): ConcentrationPoint[] {
  const out: ConcentrationPoint[] = [];
  for (let d = 0; d < length; d++) out.push(concentration(groups.map((g) => g.values[d] ?? 0)));
  return out;
}
