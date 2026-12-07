import { lifecycle, STATUS_LABELS, type ModelStatus } from "@/lib/analytics/lifecycle";
import { sliceValues, type DayWindow } from "@/lib/analytics/series";
import { sum } from "@/lib/analytics/stats";
import type { TimelineLane } from "@/components/charts/LifecycleTimeline";
import type { Annotation } from "@/components/charts/LineChart";
import { OTHER_COMPANY, type Dataset } from "@/lib/data/normalize";
import { companyColor, slotOrder } from "@/lib/viz/palette";

import { matchesCompany } from "@/features/dashboard/viewStore";

export interface Feeds {
  arrivals: ModelStatus[];
  rising: ModelStatus[];
  sunsets: ModelStatus[];
  retirements: ModelStatus[];
  /** In the catalogue but outside the daily top 50 (or status unknown): not retirements. */
  belowTop: ModelStatus[];
}

/** Lifecycle feeds, newest first (sunsets: soonest first). */
export function lifecycleFeeds(
  ds: Dataset,
  statuses: readonly ModelStatus[],
  company: string,
): Feeds {
  const keep = statuses.filter((s) => matchesCompany(company, ds.models[s.index]?.companyId ?? ""));
  const by = (st: ModelStatus["status"]) => keep.filter((s) => s.status === st);
  return {
    arrivals: by("new").sort((a, b) => (b.launchDate ?? "").localeCompare(a.launchDate ?? "")),
    rising: by("rising").sort((a, b) => (b.growthZ ?? 0) - (a.growthZ ?? 0)),
    sunsets: by("sunsetting").sort((a, b) =>
      (a.retireDate ?? "").localeCompare(b.retireDate ?? ""),
    ),
    retirements: by("retired").sort((a, b) =>
      (b.retireDate ?? b.lastSeen ?? "").localeCompare(a.retireDate ?? a.lastSeen ?? ""),
    ),
    belowTop: [...by("below-top-50"), ...by("unknown")].sort((a, b) =>
      (b.lastSeen ?? "").localeCompare(a.lastSeen ?? ""),
    ),
  };
}

/**
 * Swimlanes for the timeline: companies with traffic in the window (palette order, then by
 * volume), each with its top `perCompany` models by window tokens.
 */
export function timelineLanes(
  ds: Dataset,
  statuses: ReadonlyMap<string, ModelStatus>,
  w: DayWindow,
  company: string,
  maxCompanies = 8,
  perCompany = 5,
): TimelineLane[] {
  const from = ds.dates[w.start] ?? "";
  const last = ds.dates[ds.dates.length - 1] ?? "";
  const byCompany = new Map<
    string,
    { company: string; total: number; models: { index: number; total: number }[] }
  >();
  ds.models.forEach((m, index) => {
    if (m.isOther || m.companyId === OTHER_COMPANY || !matchesCompany(company, m.companyId)) return;
    const total = sum(sliceValues(ds.series[index] ?? [], w));
    if (total <= 0) return;
    const entry = byCompany.get(m.companyId) ?? { company: m.company, total: 0, models: [] };
    entry.total += total;
    entry.models.push({ index, total });
    byCompany.set(m.companyId, entry);
  });
  return [...byCompany.entries()]
    .sort((a, b) => slotOrder(a[0]) - slotOrder(b[0]) || b[1].total - a[1].total)
    .slice(0, maxCompanies)
    .map(([companyId, entry]) => ({
      companyId,
      company: entry.company,
      color: companyColor(companyId),
      items: entry.models
        .sort((a, b) => b.total - a.total)
        .slice(0, perCompany)
        .flatMap(({ index }) => {
          const model = ds.models[index];
          if (!model) return [];
          const st = statuses.get(model.key);
          const life = lifecycle(ds.dates, ds.series[index] ?? [], model.createdMs);
          const launch = st?.launchDate ?? life.launchDate ?? from;
          const retired = st?.status === "retired" ? (st.retireDate ?? st.lastSeen) : null;
          return [
            {
              key: model.key,
              label: model.name,
              status: st ? STATUS_LABELS[st.status] : "Stable",
              launch,
              end: retired ?? last,
              peak: life.peakDate,
              sunset: model.expiresOn,
              retired,
              censored: launch < from || life.censoredStart,
            },
          ];
        }),
    }));
}

/** Launch and retirement markers for a trend chart over `w` (one per model, capped). */
export function lifecycleAnnotations(
  ds: Dataset,
  statuses: readonly ModelStatus[],
  w: DayWindow,
  company: string,
  limit = 6,
): Annotation[] {
  const index = new Map(ds.dates.map((d, i) => [d, i - w.start]));
  const events: (Annotation & { weight: number })[] = [];
  for (const s of statuses) {
    const model = ds.models[s.index];
    if (!model || !matchesCompany(company, model.companyId)) continue;
    const weight = sum(sliceValues(ds.series[s.index] ?? [], w));
    const launch = s.firstSeen && s.firstSeen > (ds.dates[0] ?? "") ? s.firstSeen : null;
    const li = launch ? index.get(launch) : undefined;
    if (li !== undefined && li >= 0) events.push({ index: li, label: `+ ${model.name}`, weight });
    if (s.status === "retired" && s.retireDate) {
      const ri = index.get(s.retireDate);
      if (ri !== undefined && ri >= 0)
        events.push({ index: ri, label: `− ${model.name}`, kind: "retire", weight });
    }
  }
  return events
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .sort((a, b) => a.index - b.index)
    .map(({ index: i, label, kind }) => ({ index: i, label, kind }));
}
