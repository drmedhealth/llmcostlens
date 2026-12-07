import { detectAnomalies, type Anomaly } from "@/lib/analytics/robust";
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

export interface AnomalyRow extends Anomaly {
  key: string;
  label: string;
  level: Level;
  date: string;
}

/** Every anomaly inside the window across the given series, newest first. */
export function anomalyLog(
  ds: Dataset,
  w: DayWindow,
  series: readonly GroupSeries[],
  level: Level,
): AnomalyRow[] {
  const out: AnomalyRow[] = [];
  for (const g of series) {
    for (const a of detectAnomalies(g.values)) {
      if (a.index < w.start || a.index > w.end) continue;
      out.push({ ...a, key: g.key, label: g.label, level, date: ds.dates[a.index] ?? "" });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || Math.abs(b.z) - Math.abs(a.z));
}
