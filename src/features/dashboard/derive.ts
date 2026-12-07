import { OTHER_COMPANY, type Dataset } from "@/lib/data/normalize";
import {
  groupSeries,
  rankGroups,
  sliceValues,
  type DayWindow,
  type GroupSeries,
} from "@/lib/analytics/series";
import { rankDelta, rankOf, sum } from "@/lib/analytics/stats";
import { SLOT_COMPANIES, slotOf, slotOrder } from "@/lib/viz/palette";

/**
 * Company groups for colour-coded charts: one group per palette slot company that has traffic,
 * plus a single "Other" group holding every other company and OpenRouter's `other` bucket.
 * Ordered by slot so stacked neighbours are always validated colour pairs.
 */
export function slottedCompanies(ds: Dataset): GroupSeries[] {
  const groups = groupSeries(ds, "company");
  const slotted = groups.filter((g) => slotOf(g.companyId) !== null);
  const rest = groups.filter((g) => slotOf(g.companyId) === null);
  const other: GroupSeries = {
    key: OTHER_COMPANY,
    label: "Other companies",
    companyId: OTHER_COMPANY,
    company: "Other companies",
    values: ds.dates.map((_, d) => sum(rest.map((g) => g.values[d] ?? 0))),
    members: rest.flatMap((g) => g.members),
  };
  return [...slotted.sort((a, b) => slotOrder(a.companyId) - slotOrder(b.companyId)), other];
}

export const SLOT_COUNT = SLOT_COMPANIES.length;

/** The window of equal length just before `w` (clamped at the start of the data). */
export function previousWindow(w: DayWindow): DayWindow | null {
  const len = w.end - w.start + 1;
  if (w.start - len < 0) return null;
  return { start: w.start - len, end: w.start - 1 };
}

export interface LeaderRow {
  key: string;
  name: string;
  company: string;
  companyId: string;
  rank: number;
  /** Positive = moved up vs the previous window of equal length. Null = new or no history. */
  delta: number | null;
  tokens: number;
  share: number;
  spark: number[];
}

/** Model leaderboard for a window with rank change vs the previous equal window. */
export function leaderboard(ds: Dataset, w: DayWindow, limit = 15): LeaderRow[] {
  const models = groupSeries(ds, "model").filter((g) => !g.members[0]?.isOther);
  const ranked = rankGroups(models, w);
  const prev = previousWindow(w);
  const prevRanks = prev
    ? rankOf(new Map(models.map((g) => [g.key, sum(sliceValues(g.values, prev))])))
    : new Map<string, number>();
  const windowTotal = sum(sliceValues(ds.totals, w)) || 1;
  const sparkStart = Math.max(w.start, w.end - 29);
  return ranked.slice(0, limit).map((g, i) => {
    const before = prev && sum(sliceValues(g.values, prev)) > 0 ? prevRanks.get(g.key) : undefined;
    return {
      key: g.key,
      name: g.label,
      company: g.company,
      companyId: g.companyId,
      rank: i + 1,
      delta: rankDelta(before, i + 1),
      tokens: g.total,
      share: g.total / windowTotal,
      spark: g.values.slice(sparkStart, w.end + 1),
    };
  });
}
