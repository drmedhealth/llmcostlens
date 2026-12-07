"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useSettingsStore } from "@/stores/settingsStore";

import { parseViewQuery, withViewQuery } from "./urlState";
import { useViewStore } from "./viewStore";

/**
 * Two-way sync between the shared view state and the URL query. On mount (after persisted
 * settings load) the URL wins, so a shared link opens the same view; afterwards every change is
 * written back with `history.replaceState`, which adds no history entries. Next.js keeps
 * `useSearchParams` in step with replaceState.
 */
export function UrlStateSync() {
  const params = useSearchParams();
  const windowChoice = useSettingsStore((s) => s.windowChoice);
  const merge = useSettingsStore((s) => s.mergeVariants);
  const company = useViewStore((s) => s.company);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const apply = () => {
      const q = parseViewQuery(window.location.search);
      const settings = useSettingsStore.getState();
      if (q.window && q.window !== settings.windowChoice) settings.setWindowChoice(q.window);
      if (q.merge !== undefined && q.merge !== settings.mergeVariants)
        settings.setMergeVariants(q.merge);
      if (q.company) useViewStore.getState().setCompany(q.company);
      setReady(true);
    };
    if (useSettingsStore.persist.hasHydrated()) {
      apply();
      return;
    }
    return useSettingsStore.persist.onFinishHydration(apply);
  }, []);

  const search = params.toString();
  useEffect(() => {
    if (!ready) return;
    const next = withViewQuery(window.location.search, { window: windowChoice, company, merge });
    if (next !== window.location.search) {
      // `null` state: Next.js then treats this as an external update and syncs useSearchParams.
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${next}${window.location.hash}`,
      );
    }
  }, [ready, windowChoice, merge, company, search]);

  return null;
}
