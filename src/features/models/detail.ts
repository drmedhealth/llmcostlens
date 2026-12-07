import { lifecycle, type Lifecycle } from "@/lib/analytics/lifecycle";
import { observedMovingAverage, sliceValues, type DayWindow } from "@/lib/analytics/series";
import {
  doublingDays,
  fitLogLinear,
  forecastLogLinear,
  periodChange,
  sum,
  weeklyGrowth,
  type ForecastPoint,
  type LogLinearFit,
} from "@/lib/analytics/stats";
import type { Dataset, ModelInfo } from "@/lib/data/normalize";
import { addDays } from "@/lib/data/openrouter";

/** Days of history the trend line is fitted on. */
export const FIT_DAYS = 28;
export const HORIZON = 14;

export interface ModelDetail {
  model: ModelInfo;
  index: number;
  dates: string[];
  values: number[];
  /** 7-day average over the days in the top 50 (days outside it are unknown, not zero). */
  ma7: (number | null)[];
  windowTokens: number;
  share: number;
  weekOverWeek: number | null;
  fit: LogLinearFit | null;
  forecast: ForecastPoint[];
  forecastDates: string[];
  weekly: number | null;
  doubling: number | null;
  life: Lifecycle;
}

/** Find a model by series key, or by any permaslug it absorbed (links survive the merge toggle). */
export function findModel(ds: Dataset, key: string): number {
  const exact = ds.models.findIndex((m) => m.key === key);
  if (exact >= 0) return exact;
  return ds.models.findIndex((m) => m.slugs.includes(key) || key.startsWith(`${m.key}:`));
}

export function modelDetail(ds: Dataset, index: number, w: DayWindow): ModelDetail | null {
  const model = ds.models[index];
  if (!model) return null;
  const full = ds.series[index] ?? [];
  const values = sliceValues(full, w);
  const dates = ds.dates.slice(w.start, w.end + 1);
  const windowTokens = sum(values);
  const fitValues = full.slice(Math.max(0, w.end - FIT_DAYS + 1), w.end + 1);
  const fit = fitLogLinear(fitValues);
  const forecast = fit ? forecastLogLinear(fit, fitValues.length - 1, HORIZON, 0.8) : [];
  const last = dates[dates.length - 1] ?? "";
  return {
    model,
    index,
    dates,
    values,
    ma7: observedMovingAverage(full, 7).slice(w.start, w.end + 1),
    windowTokens,
    share: windowTokens / (sum(sliceValues(ds.totals, w)) || 1),
    weekOverWeek: periodChange(full, 7, w.end),
    fit,
    forecast,
    forecastDates: forecast.map((p) => addDays(last, p.step)),
    weekly: fit ? weeklyGrowth(fit.slope) : null,
    doubling: fit ? doublingDays(fit.slope) : null,
    life: lifecycle(ds.dates, full, model.createdMs),
  };
}
