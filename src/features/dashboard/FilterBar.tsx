"use client";

import { Check, Link2 } from "lucide-react";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Segmented } from "@/components/ui/Segmented";
import { longDate, utcDayInEastern } from "@/lib/analytics/format";
import { OTHER_COMPANY, companyLabel } from "@/lib/data/normalize";
import { WINDOW_CHOICES, useSettingsStore } from "@/stores/settingsStore";

import { UrlStateSync } from "./UrlStateSync";
import { WINDOW_LABELS, useView } from "./useView";
import { ALL_COMPANIES, useViewStore } from "./viewStore";

/** Copies the current URL (which mirrors the view state) to the clipboard. */
export function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-outline btn-sm"
      data-testid="copy-link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          toast.success("Link copied: it opens this exact view.");
          setTimeout(() => setCopied(false), 2000);
        } catch {
          toast.error("Could not copy. Copy the address bar instead.");
        }
      }}
    >
      {copied ? (
        <Check aria-hidden className="size-3.5" />
      ) : (
        <Link2 aria-hidden className="size-3.5" />
      )}
      <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
    </button>
  );
}

/**
 * One filter row above the charts: date window, company filter, merge variants and "Copy link".
 * The state is mirrored in the URL query on every dashboard route.
 */
export function FilterBar({ children }: { children?: ReactNode }) {
  const { ds, w, choice } = useView();
  const setWindow = useSettingsStore((s) => s.setWindowChoice);
  const merge = useSettingsStore((s) => s.mergeVariants);
  const setMerge = useSettingsStore((s) => s.setMergeVariants);
  const company = useViewStore((s) => s.company);
  const setCompany = useViewStore((s) => s.setCompany);
  const companies = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of ds?.models ?? [])
      if (m.companyId !== OTHER_COMPANY) map.set(m.companyId, m.company);
    if (company !== ALL_COMPANIES && !map.has(company)) map.set(company, companyLabel(company));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [ds, company]);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="filter-bar">
      <Suspense fallback={null}>
        <UrlStateSync />
      </Suspense>
      <Segmented
        label="Date window"
        size="sm"
        value={choice}
        onChange={setWindow}
        options={WINDOW_CHOICES.map((value) => ({ value, label: WINDOW_LABELS[value] }))}
      />
      <label className="sr-only" htmlFor="company-filter">
        Company filter
      </label>
      <select
        id="company-filter"
        data-testid="company-filter"
        className="input w-44 py-1 text-sm"
        value={company}
        onChange={(e) => setCompany(e.target.value)}
      >
        <option value={ALL_COMPANIES}>All companies</option>
        {companies.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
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
      <CopyLinkButton />
      {children}
      {ds && (
        <span className="ml-auto font-mono text-[11px] text-muted" data-testid="window-label">
          {w.start === w.end ? (
            <>
              Latest full day: {longDate(ds.dates[w.end])} ({utcDayInEastern(ds.dates[w.end])}) ·
              trend charts show 30 days
            </>
          ) : (
            <>
              {longDate(ds.dates[w.start])} to {longDate(ds.dates[w.end])} · {w.end - w.start + 1}{" "}
              days
            </>
          )}
        </span>
      )}
    </div>
  );
}
