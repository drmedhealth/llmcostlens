"use client";

import { useMemo } from "react";

import { lastDays, type DayWindow } from "@/lib/analytics/series";
import type { Dataset } from "@/lib/data/normalize";
import { useDataset } from "@/features/data/DataProvider";
import { useSettingsStore, type WindowChoice } from "@/stores/settingsStore";

export const WINDOW_LABELS: Readonly<Record<WindowChoice, string>> = {
  "7": "7D",
  "30": "30D",
  "90": "90D",
  "365": "1Y",
  all: "All",
};

/** The dataset plus the date window chosen in the shared filter row. */
export function useView(): { ds: Dataset | null; w: DayWindow; choice: WindowChoice } {
  const ds = useDataset();
  const choice = useSettingsStore((s) => s.windowChoice);
  const w = useMemo<DayWindow>(
    () => (ds ? lastDays(ds, choice === "all" ? "all" : Number(choice)) : { start: 0, end: 0 }),
    [ds, choice],
  );
  return { ds, w, choice };
}
