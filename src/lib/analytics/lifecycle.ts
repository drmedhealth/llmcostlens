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
  /**
   * "created": the catalogue launch date is within the period (a genuinely new model).
   * "entered-top-50": no catalogue date, so only its first day in the daily top 50 is known.
   */
  basis: "created" | "entered-top-50";
}

/**
 * Models new in the last `days` days: by the catalogue `created` date when known (so an older
 * model re-entering the top 50 is not new), else by the first day in the rankings, which needs
 * at least `days` days of earlier history, otherwise everything would look new.
 */
export function newEntrants(ds: Dataset, days = 14): NewEntrant[] {
  const n = ds.dates.length;
  if (n === 0) return [];
  const cutoff = n - days;
  const cutoffDate = ds.dates[Math.max(0, cutoff)] ?? "";
  const out: NewEntrant[] = [];
  ds.models.forEach((model, index) => {
    if (model.isOther) return;
    const first = (ds.series[index] ?? []).findIndex((v) => v > 0);
    if (first < 0) return;
    const firstSeen = ds.dates[first] ?? "";
    if (model.createdMs != null) {
      const created = new Date(model.createdMs).toISOString().slice(0, 10);
      if (created >= cutoffDate && first >= cutoff)
        out.push({ model, index, firstSeen, basis: "created" });
    } else if (n > days * 2 && first >= cutoff) {
      out.push({ model, index, firstSeen, basis: "entered-top-50" });
    }
  });
  return out.sort((a, b) => b.firstSeen.localeCompare(a.firstSeen));
}

// ---------- Lifecycle status ----------

export type LifecycleStatus =
  "new" | "rising" | "sunsetting" | "retired" | "below-top-50" | "unknown" | "stable";

/** Rules (precedence top to bottom), tested one by one and explained on /methodology. */
export const STATUS_RULES = {
  /** Catalogue `created`, or first day in the rankings, within this many days of the last date. */
  newDays: 14,
  /** Robust z-score of 7-day log growth (vs all models) above which a model is Rising. */
  risingZ: 2,
  /**
   * Consecutive trailing days outside the daily top 50 (after having data) that mark a model
   * "Below top 50". This is a visibility limit of the rankings, never a retirement.
   */
  belowTopDays: 7,
} as const;

/** Display order (precedence first, then the two non-alarming data-visibility statuses). */
export const STATUS_ORDER: readonly LifecycleStatus[] = [
  "retired",
  "sunsetting",
  "new",
  "rising",
  "below-top-50",
  "unknown",
  "stable",
];

export const STATUS_LABELS: Readonly<Record<LifecycleStatus, string>> = {
  new: "New",
  rising: "Rising",
  sunsetting: "Sunsetting",
  retired: "Retired",
  "below-top-50": "Below top 50",
  unknown: "Status unknown",
  stable: "Stable",
};

export interface ModelStatus {
  key: string;
  index: number;
  status: LifecycleStatus;
  /** Plain-language reason, e.g. "first seen 2 Dec 2026" or "retires 2027-01-15". */
  reason: string;
  /** 7-day log growth: ln(1 + last 7 days) - ln(1 + the 7 before). */
  growth: number | null;
  growthZ: number | null;
  rankNow: number | null;
  rankBefore: number | null;
  firstSeen: string | null;
  /** Date the model was last in the daily top 50. */
  lastSeen: string | null;
  /**
   * Retirement date: announced (Sunsetting, or Retired by a passed expiration date), or the day
   * after the model was last seen (Retired because it left the live catalogue).
   */
  retireDate: string | null;
  launchDate: string | null;
}

function isoOfMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function sumRange(values: readonly number[], start: number, end: number): number {
  let t = 0;
  for (let i = Math.max(0, start); i <= end; i++) t += values[i] ?? 0;
  return t;
}

/** Trailing run of days outside the top 50 at the end of the series (0 when the last day has traffic). */
export function trailingZeroRun(values: readonly number[]): number {
  let run = 0;
  for (let i = values.length - 1; i >= 0 && (values[i] ?? 0) <= 0; i--) run++;
  return run;
}

function medianOf(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

/**
 * Lifecycle status for every model (the `other` bucket excluded), evaluated at the last complete
 * day of the dataset (the day in progress is never part of `ds.dates`). Re-run on every refresh:
 * nothing here is a fixed list of models. Precedence:
 *
 * - Retired: absent from OpenRouter's live catalogue (once it has loaded), or its announced
 *   expiration date has passed. Nothing else retires a model: leaving the daily top 50 does not.
 * - Sunsetting: the catalogue gives an expiration date that is today or later.
 * - New: catalogue `created` within 14 days. Without a catalogue date, a first appearance in the
 *   rankings within 14 days (labelled "entered the top 50"; only when the series does not start
 *   on the first day of the data, which would be censored).
 * - Rising: robust z-score of the 7-day log growth above 2 against all models, and the 7-day
 *   rank improved.
 * - Below top 50: in the live catalogue, but outside the daily top 50 for the last 7+ days. A
 *   visibility limit of the data source, not a retirement.
 * - Status unknown: the same 7+ day absence while the catalogue is loading or failed, so whether
 *   the model still exists cannot be told. Never shown as Retired.
 * - Stable: otherwise.
 */
export function lifecycleStatuses(ds: Dataset): ModelStatus[] {
  const n = ds.dates.length;
  const end = n - 1;
  const lastDate = ds.dates[end] ?? "";
  const lastMs = Date.parse(`${lastDate}T00:00:00Z`);
  // "Today" for announced dates: the day in progress, never earlier than the day after the data.
  const nextDay = Number.isFinite(lastMs) ? isoOfMs(lastMs + 86_400_000) : "";
  const today = ds.today > nextDay ? ds.today : nextDay;
  const entries = ds.models
    .map((model, index) => ({ model, index, values: ds.series[index] ?? [] }))
    .filter((e) => !e.model.isOther);

  // 7-day sums for growth and rank.
  const now = entries.map((e) => sumRange(e.values, end - 6, end));
  const before = entries.map((e) => sumRange(e.values, end - 13, end - 7));
  const rankBy = (vals: number[]) => {
    const order = vals
      .map((v, i) => ({ v, i }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
    const ranks = new Array<number | null>(vals.length).fill(null);
    order.forEach((x, r) => {
      ranks[x.i] = r + 1;
    });
    return ranks;
  };
  const rankNow = rankBy(now);
  const rankBefore = rankBy(before);
  const growth = entries.map((_, i) =>
    n >= 14 && ((now[i] ?? 0) > 0 || (before[i] ?? 0) > 0)
      ? Math.log1p(now[i] ?? 0) - Math.log1p(before[i] ?? 0)
      : null,
  );
  // Reference distribution: models with traffic in both weeks (entries and exits would swamp it).
  const reference = growth.filter(
    (g, i): g is number => g !== null && (now[i] ?? 0) > 0 && (before[i] ?? 0) > 0,
  );
  const med = medianOf(reference);
  const scale = 1.4826 * medianOf(reference.map((g) => Math.abs(g - med)));

  return entries.map((e, i) => {
    const firstIdx = e.values.findIndex((v) => v > 0);
    let lastIdx = -1;
    for (let d = e.values.length - 1; d >= 0; d--)
      if ((e.values[d] ?? 0) > 0) {
        lastIdx = d;
        break;
      }
    const firstSeen = firstIdx >= 0 ? (ds.dates[firstIdx] ?? null) : null;
    const lastSeen = lastIdx >= 0 ? (ds.dates[lastIdx] ?? null) : null;
    const g = growth[i] ?? null;
    const z = g !== null && scale > 0 && (before[i] ?? 0) > 0 ? (g - med) / scale : null;
    const created = e.model.createdMs != null ? isoOfMs(e.model.createdMs) : null;
    const launchDate = created ?? firstSeen;
    const base = {
      key: e.model.key,
      index: e.index,
      growth: g,
      growthZ: z,
      rankNow: rankNow[i] ?? null,
      rankBefore: rankBefore[i] ?? null,
      firstSeen,
      lastSeen,
      launchDate,
    };
    const expires = e.model.expiresOn;
    if (e.model.inCatalogue === false) {
      return {
        ...base,
        status: "retired" as const,
        reason: "not in OpenRouter's live catalogue",
        retireDate: lastIdx >= 0 && lastIdx < end ? (ds.dates[lastIdx + 1] ?? null) : null,
      };
    }
    if (expires && expires < today) {
      return {
        ...base,
        status: "retired" as const,
        reason: `announced expiration date ${expires} has passed`,
        retireDate: expires,
      };
    }
    if (expires) {
      return {
        ...base,
        status: "sunsetting" as const,
        reason: `retires ${expires}`,
        retireDate: expires,
      };
    }
    const newWindowMs = STATUS_RULES.newDays * 86_400_000;
    const createdNew =
      e.model.createdMs != null &&
      lastMs - e.model.createdMs < newWindowMs &&
      e.model.createdMs <= lastMs + 86_400_000;
    // A first appearance counts only when the catalogue has no launch date: a known older model
    // re-entering the top 50 is not new.
    const seenNew =
      e.model.createdMs == null && firstIdx > 0 && firstIdx > end - STATUS_RULES.newDays;
    if (createdNew || seenNew) {
      return {
        ...base,
        status: "new" as const,
        reason: createdNew
          ? `added to the catalogue ${created ?? ""}`
          : `entered the top 50 ${firstSeen ?? ""} (launch date unknown)`,
        retireDate: null,
      };
    }
    const rnow = rankNow[i];
    const rbefore = rankBefore[i];
    if (
      z !== null &&
      z > STATUS_RULES.risingZ &&
      rnow != null &&
      rbefore != null &&
      rnow < rbefore
    ) {
      return {
        ...base,
        status: "rising" as const,
        reason: `7-day growth z = ${z.toFixed(1)}, rank ${rbefore} → ${rnow}`,
        retireDate: null,
      };
    }
    const outside = trailingZeroRun(e.values);
    if (firstIdx >= 0 && outside >= STATUS_RULES.belowTopDays) {
      const absent = `outside the daily top 50 for ${outside} days (last in it ${lastSeen ?? "–"})`;
      return e.model.inCatalogue === true
        ? {
            ...base,
            status: "below-top-50" as const,
            reason: `${absent}; still in OpenRouter's catalogue, so usage is below the cut-off, not ended`,
            retireDate: null,
          }
        : {
            ...base,
            status: "unknown" as const,
            reason: `${absent}; OpenRouter's catalogue is unavailable, so retirement cannot be told apart from low usage`,
            retireDate: null,
          };
    }
    return { ...base, status: "stable" as const, reason: "no lifecycle signal", retireDate: null };
  });
}

/** Status lookup by series key. */
export function statusMap(list: readonly ModelStatus[]): Map<string, ModelStatus> {
  return new Map(list.map((s) => [s.key, s]));
}
