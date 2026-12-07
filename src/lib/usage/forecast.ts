/**
 * Spend forecasting and anomaly detection over a daily series, all deterministic and in-browser.
 *
 * - Gaps between the first and last day are filled with zero (a day with no rows had no spend).
 * - Weekday seasonality: each weekday's mean relative to the overall mean, shrunk towards 1 when
 *   there are few weeks, so a single busy Monday does not dominate.
 * - Trend: least-squares slope of the deseasonalised last 28 days, capped so a short ramp cannot
 *   project to the moon.
 * - Uncertainty: an 80% band from the residual spread (1.28 sigma, growing with the square root
 *   of the days projected).
 * - Anomalies: a day is flagged when it sits well above the rolling median of the 14 days
 *   before it, measured in robust (MAD) units, and is also large in absolute terms.
 */

export interface DayValue {
  date: string;
  value: number;
}

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Every calendar day from the first to the last, zero where the input had no row. */
export function fillDays(days: readonly DayValue[]): DayValue[] {
  if (days.length === 0) return [];
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map<string, number>();
  for (const d of sorted) byDate.set(d.date, (byDate.get(d.date) ?? 0) + d.value);
  const start = dayMs(sorted[0]?.date ?? "");
  const end = dayMs(sorted[sorted.length - 1]?.date ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return sorted;
  const out: DayValue[] = [];
  for (let t = start; t <= end; t += DAY) {
    const date = isoDay(t);
    out.push({ date, value: byDate.get(date) ?? 0 });
  }
  return out;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** Multiplier per UTC weekday (0 = Sunday), 1 when there is too little data. */
export function weekdayFactors(days: readonly DayValue[]): number[] {
  const flat = [1, 1, 1, 1, 1, 1, 1];
  if (days.length < 14) return flat;
  const mean = days.reduce((a, d) => a + d.value, 0) / days.length;
  if (mean <= 0) return flat;
  const sums = [0, 0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of days) {
    const wd = new Date(dayMs(d.date)).getUTCDay();
    sums[wd] = (sums[wd] ?? 0) + d.value;
    counts[wd] = (counts[wd] ?? 0) + 1;
  }
  return sums.map((s, wd) => {
    const n = counts[wd] ?? 0;
    if (n === 0) return 1;
    const raw = s / n / mean;
    const weight = n / (n + 2); // shrink towards 1 with few observations
    return weight * raw + (1 - weight);
  });
}

export interface Forecast {
  /** Expected spend per day going forward, before weekday adjustment. */
  dailyBase: number;
  /** Change in daily spend per day (from the trend). */
  slope: number;
  factors: number[];
  /** Calendar month of the last day, e.g. "2026-12". */
  month: string;
  monthToDate: number;
  /** Days of that month still to come after the last day. */
  daysLeft: number;
  monthEnd: number;
  monthEndLow: number;
  monthEndHigh: number;
  next30: number;
  next30Low: number;
  next30High: number;
  /** Projected values for the rest of the month, for charting. */
  projection: DayValue[];
  /** True when there were fewer than 7 days to learn from: treat as a rough guide. */
  rough: boolean;
  /** Residual spread of daily spend: the 80% band over k days is 1.28 * sigma * sqrt(k). */
  sigma: number;
}

/** Projects spend from a daily series. Returns null for an empty series. */
export function forecast(input: readonly DayValue[]): Forecast | null {
  const days = fillDays(input);
  if (days.length === 0) return null;
  const factors = weekdayFactors(days);
  const wdOf = (date: string) => new Date(dayMs(date)).getUTCDay();
  const recent = days.slice(-28);
  const deseason = recent.map((d) => d.value / (factors[wdOf(d.date)] || 1));
  const n = deseason.length;
  const meanY = deseason.reduce((a, b) => a + b, 0) / n;
  let slope = 0;
  if (n >= 7) {
    const meanX = (n - 1) / 2;
    let sxy = 0;
    let sxx = 0;
    deseason.forEach((y, x) => {
      sxy += (x - meanX) * (y - meanY);
      sxx += (x - meanX) ** 2;
    });
    slope = sxx > 0 ? sxy / sxx : 0;
    // A trend may move the level by at most 50% over the next 30 days either way.
    const cap = (0.5 * Math.max(meanY, 0)) / 30;
    slope = Math.max(-cap, Math.min(cap, slope));
  }
  const level = Math.max(0, meanY + slope * ((n - 1) / 2));
  const resid = deseason.map((y, x) => y - (meanY + slope * (x - (n - 1) / 2)));
  const sigma =
    n > 2 ? Math.sqrt(resid.reduce((a, r) => a + r * r, 0) / (n - 2)) : Math.abs(meanY) * 0.5;

  const last = days[days.length - 1]?.date ?? "";
  const lastMs = dayMs(last);
  const project = (k: number) => {
    const t = lastMs + k * DAY;
    const date = isoDay(t);
    const base = Math.max(0, level + slope * k);
    return { date, value: base * (factors[new Date(t).getUTCDay()] ?? 1) };
  };

  const month = last.slice(0, 7);
  const lastDate = new Date(lastMs);
  const monthEndDay = new Date(
    Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const daysLeft = monthEndDay - lastDate.getUTCDate();
  const monthToDate = days.filter((d) => d.date.startsWith(month)).reduce((a, d) => a + d.value, 0);
  const projection = Array.from({ length: daysLeft }, (_, i) => project(i + 1));
  const rest = projection.reduce((a, d) => a + d.value, 0);
  const band = (k: number) => 1.28 * sigma * Math.sqrt(k);
  const next = Array.from({ length: 30 }, (_, i) => project(i + 1));
  const next30 = next.reduce((a, d) => a + d.value, 0);

  return {
    dailyBase: level,
    slope,
    factors,
    month,
    monthToDate,
    daysLeft,
    monthEnd: monthToDate + rest,
    monthEndLow: monthToDate + Math.max(0, rest - band(daysLeft)),
    monthEndHigh: monthToDate + rest + band(daysLeft),
    next30,
    next30Low: Math.max(0, next30 - band(30)),
    next30High: next30 + band(30),
    projection,
    rough: days.length < 7,
    sigma,
  };
}

export interface Anomaly {
  date: string;
  value: number;
  /** Rolling median of the 14 days before. */
  expected: number;
  /** value / expected (Infinity when expected is 0). */
  ratio: number;
  /** Robust z-score: (value - median) / (1.4826 * MAD). */
  score: number;
}

/**
 * Days that spiked: at least 7 prior days, score >= `minScore` (default 3.5), at least 1.5x the
 * median, and above `minAbs` (default 2% of the series' mean daily total, so rounding noise on
 * tiny bills is ignored).
 */
export function findAnomalies(
  input: readonly DayValue[],
  opts: { minScore?: number; minAbs?: number; window?: number } = {},
): Anomaly[] {
  const days = fillDays(input);
  const window = opts.window ?? 14;
  const minScore = opts.minScore ?? 3.5;
  const mean = days.reduce((a, d) => a + d.value, 0) / (days.length || 1);
  const minAbs = opts.minAbs ?? mean * 0.02;
  const out: Anomaly[] = [];
  days.forEach((d, i) => {
    if (i < 7) return;
    const prior = days.slice(Math.max(0, i - window), i).map((x) => x.value);
    const med = median(prior);
    const mad = median(prior.map((v) => Math.abs(v - med)));
    // A floor on the spread so a perfectly flat history does not flag every wobble.
    const spread = Math.max(1.4826 * mad, med * 0.1, minAbs);
    const score = (d.value - med) / (spread || 1);
    const ratio = med > 0 ? d.value / med : Number.POSITIVE_INFINITY;
    if (score >= minScore && ratio >= 1.5 && d.value - med >= minAbs)
      out.push({ date: d.date, value: d.value, expected: med, ratio, score });
  });
  return out;
}

export interface BudgetStatus {
  budget: number;
  monthToDate: number;
  projected: number;
  /** Share of the budget used so far (0..). */
  used: number;
  /** Projected share at month end. */
  projectedShare: number;
  /** "on-track" under 90%, "at-risk" 90-100%, "over" above 100% projected. */
  state: "on-track" | "at-risk" | "over";
  /** First projected date the budget is crossed, if it is. */
  crossDate: string | null;
  /** Average daily spend allowed for the rest of the month to land on budget. */
  dailyAllowance: number | null;
}

export function budgetStatus(f: Forecast, budget: number): BudgetStatus | null {
  if (!(budget > 0)) return null;
  const projectedShare = f.monthEnd / budget;
  let running = f.monthToDate;
  let crossDate: string | null = null;
  for (const d of f.projection) {
    running += d.value;
    if (running > budget) {
      crossDate = d.date;
      break;
    }
  }
  return {
    budget,
    monthToDate: f.monthToDate,
    projected: f.monthEnd,
    used: f.monthToDate / budget,
    projectedShare,
    state: projectedShare > 1 ? "over" : projectedShare >= 0.9 ? "at-risk" : "on-track",
    crossDate: f.monthToDate > budget ? null : crossDate,
    dailyAllowance: f.daysLeft > 0 ? Math.max(0, (budget - f.monthToDate) / f.daysLeft) : null,
  };
}
