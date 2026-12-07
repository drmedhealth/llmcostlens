"use client";

import type { ReactNode } from "react";

import { Notice } from "@/components/ui/Notice";
import type { Dataset } from "@/lib/data/normalize";
import { useDataStore } from "@/stores/dataStore";
import { useDataset } from "@/features/data/DataProvider";

/** Renders children once the dataset exists; a skeleton while loading, a notice on failure. */
export function DataGate({ children }: { children: (ds: Dataset) => ReactNode }) {
  const ds = useDataset();
  const status = useDataStore((s) => s.status);
  const error = useDataStore((s) => s.error);
  if (ds && ds.dates.length > 0) return <>{children(ds)}</>;
  if (status === "error") {
    return (
      <Notice tone="danger" title="Data failed to load" role="alert">
        {error ?? "The rankings snapshot could not be read."} Reload the page to try again.
      </Notice>
    );
  }
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading data">
      <div className="skeleton h-28" />
      <div className="skeleton h-72" />
    </div>
  );
}
