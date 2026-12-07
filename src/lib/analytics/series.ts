import type { Dataset, ModelInfo } from "@/lib/data/normalize";

import { hhi, movingAverage, rankOf, sum } from "./stats";

export type Grouping = "company" | "family" | "model";

export interface GroupSeries {
  key: string;
  label: string;
  companyId: string;
  company: string;
  values: number[];
  /** Models in this group (one for "model"). */
  members: ModelInfo[];
}

export interface DayWindow {
  /** Inclusive start index into dataset.dates. */
  start: number;
  /** Inclusive end index. */
  end: number;
}

export function fullWindow(ds: Dataset): DayWindow {
  return { start: 0, end: Math.max(0, ds.dates.length - 1) };
}

/** Last `days` days of the dataset (or all of it). */
export function lastDays(ds: Dataset, days: number | "all"): DayWindow {
  const end = Math.max(0, ds.dates.length - 1);
  if (days === "all") return { start: 0, end };
  return { start: Math.max(0, end - days + 1), end };
}

export function windowLength(w: DayWindow): number {
  return Math.max(0, w.end - w.start + 1);
}

export function sliceValues(values: readonly number[], w: DayWindow): number[] {
  return values.slice(w.start, w.end + 1);
}

function groupKey(model: ModelInfo, grouping: Grouping): { key: string; label: string } {
  if (grouping === "company") return { key: model.companyId, label: model.company };
  if (grouping === "family") {
    return model.isOther
      ? { key: "other", label: model.family }
      : { key: `${model.companyId}::${model.family}`, label: model.family };
  }
  return { key: model.key, label: model.name };
}

/** Sums model series into company / family / model groups (aligned to ds.dates). */
export function groupSeries(ds: Dataset, grouping: Grouping): GroupSeries[] {
  const groups = new Map<string, GroupSeries>();
  ds.models.forEach((model, i) => {
    const { key, label } = groupKey(model, grouping);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label,
        companyId: model.companyId,
        company: model.company,
        values: new Array<number>(ds.dates.length).fill(0),
        members: [],
      };
      groups.set(key, group);
    }
    group.members.push(model);
    const series = ds.series[i] ?? [];
    for (let d = 0; d < series.length; d++)
      group.values[d] = (group.values[d] ?? 0) + (series[d] ?? 0);
  });
  return [...groups.values()];
}

export interface Ranked extends GroupSeries {
  total: number;
  share: number;
}

/** Groups ordered by tokens in the window, with share of the window total. */
export function rankGroups(groups: readonly GroupSeries[], w: DayWindow): Ranked[] {
  const totals = groups.map((g) => sum(sliceValues(g.values, w)));
  const all = sum(totals);
  return groups
    .map((g, i) => ({ ...g, total: totals[i] ?? 0, share: all > 0 ? (totals[i] ?? 0) / all : 0 }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Daily share of each group (0..1). Days with no traffic get 0 for every group so stacked
 * charts stay well-defined.
 */
export function dailyShares(groups: readonly GroupSeries[], totals: readonly number[]): number[][] {
  return groups.map((g) =>
    g.values.map((v, d) => ((totals[d] ?? 0) > 0 ? v / (totals[d] ?? 1) : 0)),
  );
}

/** HHI per day over the given groups (companies by default). */
export function hhiSeries(groups: readonly GroupSeries[], length: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < length; d++) out.push(hhi(groups.map((g) => g.values[d] ?? 0)));
  return out;
}

/** Rank of each group on each day, 1 = most tokens; undefined when absent. */
export function dailyRanks(
  groups: readonly GroupSeries[],
  length: number,
): Map<string, (number | undefined)[]> {
  const out = new Map<string, (number | undefined)[]>(groups.map((g) => [g.key, []]));
  for (let d = 0; d < length; d++) {
    const ranks = rankOf(new Map(groups.map((g) => [g.key, g.values[d] ?? 0])));
    for (const g of groups) out.get(g.key)?.push(ranks.get(g.key));
  }
  return out;
}

/**
 * Ranks over a 7-day smoothed series sampled every `step` days. Smoothing stops weekday noise
 * from reshuffling a bump chart.
 */
export function smoothedRanks(
  groups: readonly GroupSeries[],
  w: DayWindow,
  step = 7,
): { indices: number[]; ranks: Map<string, (number | undefined)[]> } {
  const smoothed = groups.map((g) =>
    movingAverage(g.values, 7).map((v, i) => v ?? g.values[i] ?? 0),
  );
  const indices: number[] = [];
  for (let d = w.end; d >= w.start; d -= step) indices.unshift(d);
  const ranks = new Map<string, (number | undefined)[]>(groups.map((g) => [g.key, []]));
  for (const d of indices) {
    const r = rankOf(new Map(groups.map((g, i) => [g.key, smoothed[i]?.[d] ?? 0])));
    for (const g of groups) ranks.get(g.key)?.push(r.get(g.key));
  }
  return { indices, ranks };
}

/**
 * Trailing moving average of a per-model series that skips days outside the top 50 (0 or null,
 * which are unknown, not zero). Null until `minObserved` of the last `window` days were
 * observed, so a model drifting in and out of the top 50 shows a gap rather than a fake dip.
 */
export function observedMovingAverage(
  values: readonly (number | null)[],
  window = 7,
  minObserved = 4,
): (number | null)[] {
  return values.map((_, i) => {
    if (i < window - 1) return null;
    let total = 0;
    let n = 0;
    for (let j = i - window + 1; j <= i; j++) {
      const v = values[j];
      if (v != null && v > 0) {
        total += v;
        n++;
      }
    }
    return n >= minObserved ? total / n : null;
  });
}
