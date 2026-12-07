"use client";

import { useMemo } from "react";

import { lastDays, type DayWindow } from "@/lib/analytics/series";
import type { Dataset } from "@/lib/data/normalize";
import { useDataset } from "@/features/data/DataProvider";
import { useSettingsStore, type WindowChoice } from "@/stores/settingsStore";

export const WINDOW_LABELS: Readonly<Record<WindowChoice, string>> = {
  "1": "1D",
  "7": "7D",
  "30": "30D",
  "90": "90D",
  "365": "1Y",
  all: "All",
};

/** Shortest span a trend chart draws: with "Latest day" selected, lines keep this backdrop. */
export const TREND_MIN_DAYS = 30;

/**
 * The dataset plus the date window chosen in the shared filter row.
 * - `w`: the chosen window. Totals, rankings, tables and KPIs use it.
 * - `tw`: the window for charts that draw change over time. Same as `w`, except for
 *   "Latest day", where a one-point line would say nothing: it widens to the last 30 days.
 */
export function useView(): {
  ds: Dataset | null;
  w: DayWindow;
  tw: DayWindow;
  choice: WindowChoice;
} {
  const ds = useDataset();
  const choice = useSettingsStore((s) => s.windowChoice);
  const w = useMemo<DayWindow>(
    () => (ds ? lastDays(ds, choice === "all" ? "all" : Number(choice)) : { start: 0, end: 0 }),
    [ds, choice],
  );
  const tw = useMemo<DayWindow>(
    () =>
      ds && choice !== "all" && Number(choice) < TREND_MIN_DAYS ? lastDays(ds, TREND_MIN_DAYS) : w,
    [ds, choice, w],
  );
  return { ds, w, tw, choice };
}
