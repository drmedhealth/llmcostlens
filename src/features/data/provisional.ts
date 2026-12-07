import type { Annotation, LineSeries } from "@/components/charts/LineChart";
import { compact, longDate } from "@/lib/analytics/format";
import type { DayWindow } from "@/lib/analytics/series";
import type { Dataset } from "@/lib/data/normalize";

/**
 * The current UTC day is still in progress: `buildDataset` keeps it out of `ds.dates`, so no
 * statistic reads it. These helpers only DRAW it, as a dashed point labelled provisional, on a
 * trend chart whose window ends at the last complete day.
 */
export const PROVISIONAL_LABEL = "Today so far (provisional, day in progress)";

export interface ProvisionalPoint {
  date: string;
  value: number;
}

/** Today's partial value for the chart, or null when there is none or the window ends earlier. */
export function provisionalPoint(
  ds: Dataset,
  w: DayWindow,
  value: (p: NonNullable<Dataset["provisional"]>) => number,
): ProvisionalPoint | null {
  const p = ds.provisional;
  if (!p || ds.dates.length === 0 || w.end !== ds.dates.length - 1) return null;
  return { date: p.date, value: value(p) };
}

/**
 * Chart pieces for the provisional day appended after `dates.length` observed days: a dashed
 * segment from the last observed value to today's partial value, and a labelled marker.
 */
export function provisionalPieces(
  observed: number,
  lastValue: number | null,
  point: ProvisionalPoint,
  color: string,
  extraLength = 1,
): { series: LineSeries; annotation: Annotation } {
  const values: (number | null)[] = new Array<number | null>(observed + extraLength).fill(null);
  if (observed > 0) values[observed - 1] = lastValue;
  values[observed] = point.value;
  return {
    series: {
      key: "provisional",
      label: PROVISIONAL_LABEL,
      color,
      values,
      dashed: true,
      width: 1.5,
    },
    annotation: { index: observed, label: "Provisional: day in progress", kind: "retire" },
  };
}

/** One-line footnote for KPI strips and chart notes. */
export function provisionalNote(ds: Dataset): string | null {
  const p = ds.provisional;
  if (!p) return null;
  const last = ds.dates[ds.dates.length - 1];
  return `Figures cover complete UTC days${last ? ` to ${longDate(last)}` : ""}. Today (${longDate(p.date)}) is still in progress: ${compact(p.total)} tokens so far, provisional and left out of every statistic.`;
}
