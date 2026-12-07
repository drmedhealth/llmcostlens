import { OTHER_COMPANY, companyLabel, type Dataset } from "@/lib/data/normalize";
import { companyShares, type VercelRow } from "@/lib/data/vercel";

import { spearman } from "./resample";
import { groupSeries } from "./series";
import { mean } from "./stats";

/**
 * OpenRouter vs Vercel AI Gateway, aligned by company and date, like with like:
 *
 * - Both sides are shares of that source's TOTAL tokens (OpenRouter's total includes its `other`
 *   row, the models outside the daily top 50; Vercel's lab shares already cover every lab).
 * - Only companies present in both sources over the compared dates are shown by name. Every other
 *   company, plus OpenRouter's unattributed long tail, is pooled into one "Other" bucket on each
 *   side, so both sides sum to 100% over the same set of names.
 * - Divergence and rank agreement are computed over the shared companies only.
 *
 * Company ids come from the one shared mapping table (`companies.ts`).
 */

/** Key of the pooled bucket on each side. */
export const OTHER_POOL = "__other";
export const OTHER_POOL_LABEL = "Other (not in both sources)";

export interface SourceComparison {
  /** Dates present in both sources, ascending. */
  dates: string[];
  /** Companies present in both sources, by average share (the pool is not listed). */
  companies: { id: string; label: string }[];
  /** Company id (and OTHER_POOL) -> daily share (0..1) of the source's total on `dates`. */
  openrouter: Map<string, number[]>;
  vercel: Map<string, number[]>;
}

/** Daily OpenRouter company shares of ALL tokens (the `other` row is in the denominator). */
export function openRouterCompanyShares(ds: Dataset): Map<string, number[]> {
  const groups = groupSeries(ds, "company").filter((g) => g.key !== OTHER_COMPANY);
  return new Map(
    groups.map((g) => [
      g.key,
      g.values.map((v, d) => ((ds.totals[d] ?? 0) > 0 ? v / (ds.totals[d] ?? 1) : 0)),
    ]),
  );
}

export function compareSources(ds: Dataset, vercelRows: readonly VercelRow[]): SourceComparison {
  const v = companyShares(vercelRows, "tokens");
  const orAll = openRouterCompanyShares(ds);
  const orIndex = new Map(ds.dates.map((d, i) => [d, i]));
  const vIndex = new Map(v.dates.map((d, i) => [d, i]));
  const dates = ds.dates.filter((d) => vIndex.has(d));
  const align = (series: readonly number[] | undefined, index: Map<string, number>) =>
    dates.map((d) => series?.[index.get(d) ?? -1] ?? 0);
  const present = (series: readonly number[]) => series.some((x) => x > 0);

  const shared: string[] = [];
  for (const [id, series] of orAll) {
    if (id === OTHER_COMPANY) continue;
    const a = align(series, orIndex);
    const b = align(v.byCompany.get(id), vIndex);
    if (present(a) && present(b)) shared.push(id);
  }

  const openrouter = new Map<string, number[]>();
  const vercel = new Map<string, number[]>();
  for (const id of shared) {
    openrouter.set(id, align(orAll.get(id), orIndex));
    vercel.set(id, align(v.byCompany.get(id), vIndex));
  }
  // The pool is whatever the shared companies leave: the rest of each source's total.
  const pool = (named: Map<string, number[]>) =>
    dates.map((_, d) => {
      let t = 0;
      for (const series of named.values()) t += series[d] ?? 0;
      return Math.max(0, 1 - t);
    });
  openrouter.set(OTHER_POOL, pool(openrouter));
  vercel.set(OTHER_POOL, pool(vercel));

  const companies = shared
    .map((id) => ({
      id,
      label: companyLabel(id),
      weight: mean(openrouter.get(id) ?? []) + mean(vercel.get(id) ?? []),
    }))
    .sort((x, y) => y.weight - x.weight)
    .map(({ id, label }) => ({ id, label }));
  return { dates, companies, openrouter, vercel };
}

/** Percentage-point gap per day: Vercel share minus OpenRouter share (fractions, so 0.05 = 5 pp). */
export function divergence(cmp: SourceComparison, id: string): number[] {
  const a = cmp.openrouter.get(id) ?? [];
  const b = cmp.vercel.get(id) ?? [];
  return cmp.dates.map((_, d) => (b[d] ?? 0) - (a[d] ?? 0));
}

/**
 * Spearman's rho per day between the two sources' rankings of the companies present in both
 * (the pooled Other bucket is left out: it is not a company). Null with fewer than 3.
 */
export function rankAgreement(cmp: SourceComparison): (number | null)[] {
  const ids = cmp.companies.map((c) => c.id);
  return cmp.dates.map((_, d) =>
    spearman(
      ids.map((id) => cmp.openrouter.get(id)?.[d] ?? 0),
      ids.map((id) => cmp.vercel.get(id)?.[d] ?? 0),
    ),
  );
}

export interface LinearTrend {
  /** Change per day. */
  slope: number;
  intercept: number;
  n: number;
}

/** Ordinary least squares of y on its index, skipping nulls; null with fewer than 3 points. */
export function linearTrend(values: readonly (number | null)[]): LinearTrend | null {
  const xs: number[] = [];
  const ys: number[] = [];
  values.forEach((v, i) => {
    if (v != null && Number.isFinite(v)) {
      xs.push(i);
      ys.push(v);
    }
  });
  if (xs.length < 3) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * ((ys[i] ?? 0) - my);
    sxx += (x - mx) ** 2;
  });
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, n: xs.length };
}

/** 7-day trailing mean of a series with gaps (nulls are skipped, not zero). */
export function rollingMean(values: readonly (number | null)[], window = 7): (number | null)[] {
  return values.map((_, i) => {
    const slice = values
      .slice(Math.max(0, i - window + 1), i + 1)
      .filter((v): v is number => v != null);
    return i >= window - 1 && slice.length > 0 ? mean(slice) : null;
  });
}

export interface EarnPerToken {
  id: string;
  label: string;
  tokenShare: number;
  spendShare: number;
  /** spendShare / tokenShare: above 1 earns more per token than the gateway average. */
  ratio: number | null;
}

/**
 * "Who earns per token" on Vercel: each lab's average spend share against its average token
 * share over the given dates. The ratio is relative revenue per token versus the gateway mean.
 */
export function spendVsTokens(
  rows: readonly VercelRow[],
  from: string,
  to: string,
  minTokenShare = 0.002,
): EarnPerToken[] {
  const inRange = rows.filter((r) => r.date >= from && r.date <= to);
  const tokens = companyShares(inRange, "tokens");
  const spend = companyShares(inRange, "spend");
  const ids = new Set([...tokens.byCompany.keys(), ...spend.byCompany.keys()]);
  return [...ids]
    .map((id) => {
      const t = mean(tokens.byCompany.get(id) ?? []);
      const s = mean(spend.byCompany.get(id) ?? []);
      return {
        id,
        label: tokens.labels.get(id) ?? spend.labels.get(id) ?? id,
        tokenShare: t,
        spendShare: s,
        ratio: t > 0 ? s / t : null,
      };
    })
    .filter((e) => e.tokenShare >= minTokenShare)
    .sort((a, b) => b.tokenShare - a.tokenShare);
}
