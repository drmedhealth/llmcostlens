import { companyHex } from "@/lib/viz/palette";
import type { Dataset } from "@/lib/data/normalize";
import { groupSeries, rankGroups, type DayWindow } from "@/lib/analytics/series";

/** A models x days grid for the 3D bar fields and their 2D twin. */
export interface BarGrid {
  rows: { key: string; label: string; companyId: string; company: string }[];
  dates: string[];
  /** values[row][col] = tokens */
  values: number[][];
}

/** Top `topN` models (by tokens in the window, `other` excluded) over the window's days. */
export function buildGrid(
  ds: Dataset,
  w: DayWindow,
  topN: number,
  companyFilter: ReadonlySet<string> | null = null,
): BarGrid {
  const ranked = rankGroups(groupSeries(ds, "model"), w).filter(
    (g) => !g.members[0]?.isOther && (companyFilter === null || companyFilter.has(g.companyId)),
  );
  const top = ranked.slice(0, topN);
  return {
    rows: top.map((g) => ({
      key: g.key,
      label: g.label,
      companyId: g.companyId,
      company: g.company,
    })),
    dates: ds.dates.slice(w.start, w.end + 1),
    values: top.map((g) => g.values.slice(w.start, w.end + 1)),
  };
}

/** log10 range [lo, hi] of the positive values, or null when there are none. */
export interface LogDomain {
  lo: number;
  hi: number;
}

export function logDomain(values: readonly (readonly number[])[]): LogDomain | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of values)
    for (const v of row)
      if (v > 0) {
        const l = Math.log10(v);
        if (l < lo) lo = l;
        if (l > hi) hi = l;
      }
  return Number.isFinite(lo) ? { lo, hi } : null;
}

/**
 * One log domain over every named model in the dataset, so heights stay comparable while the
 * time scrubber moves (a per-window domain would silently rescale the axis).
 */
export function datasetLogDomain(ds: Dataset): LogDomain | null {
  return logDomain(ds.series.filter((_, i) => !ds.models[i]?.isOther));
}

/** Height of one value in 0..1 on a log scale (0 = no traffic); 0.06 floor keeps tails visible. */
export function logHeight(v: number, d: LogDomain): number {
  if (!(v > 0)) return 0;
  const span = d.hi - d.lo || 1;
  return 0.06 + 0.94 * Math.min(1, Math.max(0, (Math.log10(v) - d.lo) / span));
}

/** Inverse of `logHeight` (for axis ticks). */
export function heightToValue(h: number, d: LogDomain): number {
  const span = d.hi - d.lo || 1;
  return 10 ** (d.lo + ((h - 0.06) / 0.94) * span);
}

/** Height on a log scale, 0..1 (0 = no traffic), so long tails stay visible next to leaders. */
export function logHeights(
  values: readonly (readonly number[])[],
  domain: LogDomain | null = logDomain(values),
): number[][] {
  if (!domain) return values.map((row) => row.map(() => 0));
  return values.map((row) => row.map((v) => logHeight(v, domain)));
}

/** Whole-decade ticks inside the domain: [{ value: 1e9, h: 0.42 }, ...]. */
export function logTicks(d: LogDomain, max = 5): { value: number; h: number }[] {
  const first = Math.ceil(d.lo);
  const last = Math.floor(d.hi);
  const decades: number[] = [];
  for (let e = first; e <= last; e++) decades.push(e);
  const step = Math.max(1, Math.ceil(decades.length / max));
  return decades
    .filter((_, i) => i % step === 0)
    .map((e) => ({ value: 10 ** e, h: logHeight(10 ** e, d) }));
}

export function rowColors(grid: BarGrid, dark: boolean): string[] {
  return grid.rows.map((r) => companyHex(r.companyId, dark));
}
