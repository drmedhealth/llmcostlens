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

/** Height on a log scale, 0..1 (0 = no traffic), so long tails stay visible next to leaders. */
export function logHeights(values: readonly (readonly number[])[]): number[][] {
  let lo = Infinity;
  let hi = 0;
  for (const row of values)
    for (const v of row)
      if (v > 0) {
        lo = Math.min(lo, Math.log10(v));
        hi = Math.max(hi, Math.log10(v));
      }
  if (!Number.isFinite(lo)) return values.map((row) => row.map(() => 0));
  const span = hi - lo || 1;
  return values.map((row) =>
    row.map((v) => (v > 0 ? 0.06 + (0.94 * (Math.log10(v) - lo)) / span : 0)),
  );
}

export function rowColors(grid: BarGrid, dark: boolean): string[] {
  return grid.rows.map((r) => companyHex(r.companyId, dark));
}
