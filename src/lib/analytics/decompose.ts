import type { Dataset } from "@/lib/data/normalize";

import { sliceValues, type DayWindow, type GroupSeries } from "./series";
import { mean, sum } from "./stats";

// ---------- Growth decomposition ----------

export interface Contribution {
  key: string;
  label: string;
  companyId: string;
  /** Average tokens per day in the first and last 7 days of the window. */
  before: number;
  after: number;
  /** after - before, tokens per day. */
  delta: number;
  /** delta / total before: this group's contribution to total growth (sums to total growth). */
  contribution: number;
}

export interface Decomposition {
  totalBefore: number;
  totalAfter: number;
  /** Relative growth of the total, (after - before) / before; null when before is 0. */
  growth: number | null;
  /** Largest contributors by |delta| (at most `limit`), then one "All others" row. */
  items: Contribution[];
  /** Days averaged at each end. */
  span: number;
}

/**
 * Splits the change in total daily tokens between the start and end of a window into each
 * group's contribution. Ends are 7-day averages so weekday cycles cancel. Because the total is a
 * sum, the contributions add up exactly: growth = sum_c (after_c - before_c) / total_before.
 */
export function decomposeGrowth(
  groups: readonly GroupSeries[],
  w: DayWindow,
  limit = 8,
): Decomposition {
  const len = w.end - w.start + 1;
  const span = Math.max(1, Math.min(7, Math.floor(len / 2)));
  const head: DayWindow = { start: w.start, end: w.start + span - 1 };
  const tail: DayWindow = { start: w.end - span + 1, end: w.end };
  const rows = groups.map((g) => {
    const before = mean(sliceValues(g.values, head));
    const after = mean(sliceValues(g.values, tail));
    return { key: g.key, label: g.label, companyId: g.companyId, before, after };
  });
  const totalBefore = sum(rows.map((r) => r.before));
  const totalAfter = sum(rows.map((r) => r.after));
  const withDelta = rows
    .map((r) => ({
      ...r,
      delta: r.after - r.before,
      contribution: totalBefore > 0 ? (r.after - r.before) / totalBefore : 0,
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const top = withDelta.slice(0, limit);
  const rest = withDelta.slice(limit);
  const items: Contribution[] = [...top];
  if (rest.length > 0) {
    const before = sum(rest.map((r) => r.before));
    const after = sum(rest.map((r) => r.after));
    items.push({
      key: "__rest",
      label: `All others (${rest.length})`,
      companyId: "other",
      before,
      after,
      delta: after - before,
      contribution: totalBefore > 0 ? (after - before) / totalBefore : 0,
    });
  }
  return {
    totalBefore,
    totalAfter,
    growth: totalBefore > 0 ? (totalAfter - totalBefore) / totalBefore : null,
    items,
    span,
  };
}

// ---------- Launch cohorts ----------

export interface Cohort {
  /** "2026-11", or "earlier". */
  key: string;
  label: string;
  /** Model series keys in the cohort. */
  members: string[];
  /** Daily share of identified tokens (the `other` row excluded), 0..1. */
  shares: number[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return y && m ? `${MONTHS[m - 1] ?? ""} ${y}` : ym;
}

/**
 * Launch month of each model: the catalogue `created` month when known, else the month of its
 * first day with traffic. A series that starts on the first day of the data has no observed
 * launch and goes to "earlier".
 */
export function launchMonth(ds: Dataset, index: number): string {
  const model = ds.models[index];
  if (model?.createdMs != null) return new Date(model.createdMs).toISOString().slice(0, 7);
  const first = (ds.series[index] ?? []).findIndex((v) => v > 0);
  if (first <= 0) return "earlier";
  return (ds.dates[first] ?? "").slice(0, 7);
}

/**
 * Groups models by launch month: the `recent` latest months that have models each get a cohort,
 * every older month (and unknown launches) pools into "Earlier". Shares are of identified tokens
 * per day, so the stack sums to 100% wherever any identified model has traffic.
 */
export function launchCohorts(ds: Dataset, recent = 6): Cohort[] {
  const byMonth = new Map<string, number[]>();
  ds.models.forEach((model, index) => {
    if (model.isOther) return;
    const month = launchMonth(ds, index);
    const list = byMonth.get(month) ?? [];
    list.push(index);
    byMonth.set(month, list);
  });
  const lastMonth = (ds.dates[ds.dates.length - 1] ?? "").slice(0, 7);
  const months = [...byMonth.keys()]
    .filter((m) => m !== "earlier" && m <= lastMonth)
    .sort()
    .reverse()
    .slice(0, recent);
  const keep = new Set(months);
  const groups = new Map<string, number[]>([["earlier", []]]);
  for (const m of [...months].reverse()) groups.set(m, []);
  for (const [month, indices] of byMonth) {
    const target = keep.has(month) ? month : "earlier";
    groups.get(target)?.push(...indices);
  }
  const identified = ds.dates.map((_, d) =>
    sum(ds.models.map((m, i) => (m.isOther ? 0 : (ds.series[i]?.[d] ?? 0)))),
  );
  return [...groups.entries()]
    .filter(([, indices]) => indices.length > 0)
    .map(([key, indices]) => ({
      key,
      label: key === "earlier" ? "Earlier" : monthLabel(key),
      members: indices.map((i) => ds.models[i]?.key ?? ""),
      shares: ds.dates.map((_, d) => {
        const total = identified[d] ?? 0;
        if (total <= 0) return 0;
        return sum(indices.map((i) => ds.series[i]?.[d] ?? 0)) / total;
      }),
    }));
}
