import { detectAnomalies, topExits, type Anomaly } from "@/lib/analytics/robust";
import { groupSeries, rankGroups, type DayWindow, type GroupSeries } from "@/lib/analytics/series";
import { OTHER_COMPANY, type Dataset } from "@/lib/data/normalize";

import { matchesCompany } from "@/features/dashboard/viewStore";

export type Level = "company" | "model";

/** Series the insights page analyses: the largest companies or models in the window. */
export function candidateSeries(
  ds: Dataset,
  w: DayWindow,
  level: Level,
  company: string,
  limit = level === "company" ? 10 : 15,
): GroupSeries[] {
  return rankGroups(groupSeries(ds, level), w)
    .filter(
      (g) =>
        g.total > 0 &&
        g.key !== OTHER_COMPANY &&
        !g.members[0]?.isOther &&
        matchesCompany(company, g.companyId),
    )
    .slice(0, limit);
}

/**
 * Event kinds in the log. "left-top-50" is not an anomaly: the model dropped below OpenRouter's
 * daily top-50 cut-off, so its usage from then on is unknown, not zero.
 */
export type EventKind = "spike" | "drop" | "left-top-50";

export interface AnomalyRow extends Omit<Anomaly, "z" | "expected"> {
  key: string;
  label: string;
  level: Level;
  date: string;
  kind: EventKind;
  /** Robust z (null for a top-50 exit, which is not a statistical test). */
  z: number | null;
  expected: number | null;
  /** Context, e.g. the member models that left the top 50 on a company's drop day. */
  note: string | null;
}

/** Member models of a group that left the daily top 50 on day `d`. */
function exitsOn(ds: Dataset, group: GroupSeries, d: number): string[] {
  const names: string[] = [];
  for (const m of group.members) {
    const series = ds.series[ds.models.indexOf(m)] ?? [];
    if ((series[d - 1] ?? 0) > 0 && !((series[d] ?? 0) > 0)) names.push(m.name);
  }
  return names;
}

/**
 * Every anomaly and top-50 exit inside the window across the given series, newest first.
 * Days outside the top 50 are censored (never flagged). A company drop on a day when one of its
 * models left the top 50 is annotated, because part of the drop is that model becoming
 * invisible, not usage falling.
 */
export function anomalyLog(
  ds: Dataset,
  w: DayWindow,
  series: readonly GroupSeries[],
  level: Level,
): AnomalyRow[] {
  const out: AnomalyRow[] = [];
  const inWindow = (i: number) => i >= w.start && i <= w.end;
  for (const g of series) {
    for (const a of detectAnomalies(g.values)) {
      if (!inWindow(a.index)) continue;
      const exited = level === "company" && a.direction === "drop" ? exitsOn(ds, g, a.index) : [];
      out.push({
        ...a,
        key: g.key,
        label: g.label,
        level,
        date: ds.dates[a.index] ?? "",
        kind: a.direction,
        note: exited.length > 0 ? `${exited.join(", ")} left the top 50 that day` : null,
      });
    }
    if (level === "model") {
      for (const i of topExits(g.values)) {
        if (!inWindow(i)) continue;
        out.push({
          index: i,
          value: 0,
          direction: "drop",
          key: g.key,
          label: g.label,
          level,
          date: ds.dates[i] ?? "",
          kind: "left-top-50",
          z: null,
          expected: null,
          note: "usage below the daily top-50 cut-off from this day (unknown, not zero)",
        });
      }
    }
  }
  return out.sort(
    (a, b) => b.date.localeCompare(a.date) || Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0),
  );
}
