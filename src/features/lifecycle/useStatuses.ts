"use client";

import { useMemo } from "react";

import { lifecycleStatuses, statusMap, type ModelStatus } from "@/lib/analytics/lifecycle";
import type { Dataset } from "@/lib/data/normalize";

/**
 * Lifecycle statuses for the current dataset. The dataset object is rebuilt on every live
 * refresh and catalogue load, so statuses are re-evaluated automatically.
 */
export function useStatuses(ds: Dataset | null): {
  list: ModelStatus[];
  byKey: Map<string, ModelStatus>;
} {
  return useMemo(() => {
    const list = ds ? lifecycleStatuses(ds) : [];
    return { list, byKey: statusMap(list) };
  }, [ds]);
}
