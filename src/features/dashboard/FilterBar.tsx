"use client";

import type { ReactNode } from "react";

import { Segmented } from "@/components/ui/Segmented";
import { longDate } from "@/lib/analytics/format";
import { WINDOW_CHOICES, useSettingsStore } from "@/stores/settingsStore";

import { WINDOW_LABELS, useView } from "./useView";

/** One filter row above the charts: date window and the merge-variants toggle. */
export function FilterBar({ children }: { children?: ReactNode }) {
  const { ds, w, choice } = useView();
  const setWindow = useSettingsStore((s) => s.setWindowChoice);
  const merge = useSettingsStore((s) => s.mergeVariants);
  const setMerge = useSettingsStore((s) => s.setMergeVariants);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="filter-bar">
      <Segmented
        label="Date window"
        size="sm"
        value={choice}
        onChange={setWindow}
        options={WINDOW_CHOICES.map((value) => ({ value, label: WINDOW_LABELS[value] }))}
      />
      <button
        type="button"
        className="btn-outline btn-sm"
        aria-pressed={merge}
        onClick={() => setMerge(!merge)}
        title="Fold dated snapshots and :variants (e.g. :free, :thinking) into one model"
      >
        <span
          aria-hidden
          className={
            merge
              ? "inline-block size-2 bg-accent ring-1 ring-ink"
              : "inline-block size-2 ring-1 ring-line"
          }
        />
        Merge variants
      </button>
      {children}
      {ds && (
        <span className="ml-auto font-mono text-[11px] text-muted">
          {longDate(ds.dates[w.start])} to {longDate(ds.dates[w.end])} · {w.end - w.start + 1} days
        </span>
      )}
    </div>
  );
}
