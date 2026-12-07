import type { Dataset, ModelInfo } from "@/lib/data/normalize";

import { movingAverage } from "./stats";

const DAY_MS = 86_400_000;

export interface Lifecycle {
  /** Launch date: `created` from the models list, else the first day with traffic. */
  launchDate: string | null;
  launchSource: "created" | "first-seen" | null;
  firstSeen: string | null;
  peakDate: string | null;
  /** Peak of the 7-day average. */
  peakValue: number;
  daysToPeak: number | null;
  /** Days from peak until the 7-day average first fell to half of the peak; null if it has not. */
  halfLifeDays: number | null;
  /** True when the series starts inside the window, so the launch may be before the data. */
  censoredStart: boolean;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** Launch, peak and decay from a model's daily tokens (smoothed with a 7-day average). */
export function lifecycle(
  dates: readonly string[],
  values: readonly number[],
  createdMs: number | null,
): Lifecycle {
  const firstIndex = values.findIndex((v) => v > 0);
  const firstSeen = firstIndex >= 0 ? (dates[firstIndex] ?? null) : null;
  const created = createdMs != null ? new Date(createdMs).toISOString().slice(0, 10) : null;
  const launchDate = created ?? firstSeen;
  const launchSource = created ? "created" : firstSeen ? "first-seen" : null;
  const ma = movingAverage(values, 7);
  let peakIndex = -1;
  let peakValue = 0;
  ma.forEach((v, i) => {
    if (v != null && v > peakValue) {
      peakValue = v;
      peakIndex = i;
    }
  });
  const peakDate = peakIndex >= 0 ? (dates[peakIndex] ?? null) : null;
  let halfLifeDays: number | null = null;
  if (peakIndex >= 0) {
    for (let i = peakIndex + 1; i < ma.length; i++) {
      const v = ma[i];
      if (v != null && v <= peakValue / 2) {
        halfLifeDays = i - peakIndex;
        break;
      }
    }
  }
  const daysToPeak = launchDate && peakDate ? Math.max(0, daysBetween(launchDate, peakDate)) : null;
  return {
    launchDate,
    launchSource,
    firstSeen,
    peakDate,
    peakValue,
    daysToPeak,
    halfLifeDays,
    censoredStart: firstIndex === 0 && (created == null || created < (dates[0] ?? "")),
  };
}

export interface NewEntrant {
  model: ModelInfo;
  index: number;
  firstSeen: string;
}

/**
 * Models whose first day with traffic falls within the last `days` days. Needs at least
 * `days` days of earlier history, otherwise everything would look new.
 */
export function newEntrants(ds: Dataset, days = 14): NewEntrant[] {
  const n = ds.dates.length;
  if (n <= days * 2) return [];
  const cutoff = n - days;
  const out: NewEntrant[] = [];
  ds.models.forEach((model, index) => {
    if (model.isOther) return;
    const first = (ds.series[index] ?? []).findIndex((v) => v > 0);
    if (first >= cutoff) out.push({ model, index, firstSeen: ds.dates[first] ?? "" });
  });
  return out.sort((a, b) => b.firstSeen.localeCompare(a.firstSeen));
}
