"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

import {
  POLL_WINDOW_DAYS,
  createPoller,
  incrementRequestCount,
  intervalMs,
  mergeRows,
  readRequestCount,
} from "@/lib/data/live";
import { buildDataset, type Dataset } from "@/lib/data/normalize";
import { loadModels } from "@/lib/data/modelsCache";
import {
  DataError,
  addDays,
  fetchRankings,
  toIsoDate,
  windowEndingAt,
} from "@/lib/data/openrouter";
import { loadSnapshot } from "@/lib/data/snapshot";
import { loadApiKey } from "@/lib/crypto/keyStore";
import { useDataStore } from "@/stores/dataStore";
import { useSettingsStore } from "@/stores/settingsStore";

import { isDataRoute } from "./dataRoutes";

const DatasetContext = createContext<Dataset | null>(null);

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function session(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

function errorText(error: unknown): string {
  if (error instanceof DataError) return error.message;
  return error instanceof Error ? error.message : "Live data failed.";
}

/** Counts one Data API request against this browser's daily budget and updates the UI. */
function countRequest() {
  const count = incrementRequestCount(storage());
  useDataStore.getState().setLive({ requestsToday: count });
}

async function requireKey(): Promise<string> {
  const key = await loadApiKey("openrouter");
  if (!key) throw new DataError("auth", "No OpenRouter key saved.");
  return key;
}

/** Full 366-day fetch: only on first live load or a manual refresh. */
async function fullFetch(signal?: AbortSignal) {
  const apiKey = await requireKey();
  countRequest();
  const { start, end } = windowEndingAt(toIsoDate(new Date()));
  const response = await fetchRankings({ apiKey, start, end, signal });
  useDataStore.getState().setLiveData(response.data, response.meta);
}

/** Small poll: the last couple of days, merged into the cached series. */
async function smallPoll(signal?: AbortSignal) {
  const apiKey = await requireKey();
  countRequest();
  const end = toIsoDate(new Date());
  const start = addDays(end, -(POLL_WINDOW_DAYS - 1));
  const response = await fetchRankings({ apiKey, start, end, signal });
  const state = useDataStore.getState();
  // The poll's own meta describes only its 2-day window: keep the full range from the 366-day
  // fetch and take only the new as-of time (and version) from the poll.
  const base = state.meta ?? response.meta;
  state.setLiveData(mergeRows(state.rows, response.data), {
    ...base,
    as_of: response.meta.as_of,
    ...(response.meta.version !== undefined ? { version: response.meta.version } : {}),
    start_date: base.start_date ?? response.meta.start_date,
    end_date:
      base.end_date && response.meta.end_date && response.meta.end_date > base.end_date
        ? response.meta.end_date
        : (base.end_date ?? response.meta.end_date),
  });
}

/**
 * Loads the snapshot, refreshes public pricing, and runs live mode when an OpenRouter key exists,
 * but only once a page wants data (a data route, or a component reading the dataset). Static
 * pages make no data request at all.
 */
function DataLoader() {
  const hasKey = useSettingsStore((s) => Boolean(s.storedKeys.openrouter));
  const keysLoaded = useSettingsStore((s) => s.keysLoaded);
  const liveInterval = useSettingsStore((s) => s.liveInterval);
  const wanted = useDataStore((s) => s.wanted);
  const pathname = usePathname();

  useEffect(() => {
    if (isDataRoute(pathname)) useDataStore.getState().requestData();
  }, [pathname]);

  // Saving a key (a user action, e.g. on /settings) turns live mode on straight away. A key that
  // was already stored when the page loaded does not: static pages stay request-free.
  const keySeen = useRef<boolean | null>(null);
  useEffect(() => {
    if (!keysLoaded) return;
    if (keySeen.current === false && hasKey) useDataStore.getState().requestData();
    keySeen.current = hasKey;
  }, [keysLoaded, hasKey]);

  useEffect(() => {
    useDataStore.getState().setLive({ requestsToday: readRequestCount(storage()) });
  }, []);

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    loadSnapshot()
      .then((rankings) => {
        if (cancelled) return;
        useDataStore.getState().setSnapshot({
          rows: rankings.data,
          meta: rankings.meta,
          fetchedAt: rankings.fetched_at ?? null,
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) useDataStore.getState().setError(errorText(error));
      });
    // OpenRouter's public catalogue (names, prices), looked up live and cached for this session
    // only. Without it the dashboard still works on prettified slugs; cost views say so.
    const getModels = (force: boolean) => {
      const store = useDataStore.getState();
      store.setModelsStatus("loading");
      loadModels({ storage: session(), force })
        .then((models) => {
          if (!cancelled) useDataStore.getState().setModels(models);
        })
        .catch(() => {
          if (!cancelled) useDataStore.getState().setModelsStatus("error");
        });
    };
    getModels(false);
    useDataStore.getState().setRetryModels(() => getModels(true));
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  // Live mode: full fetch once, then small polls at the chosen interval.
  const hadLiveData = useDataStore((s) => s.source === "live");
  useEffect(() => {
    if (!keysLoaded || !wanted) return;
    const store = useDataStore.getState();
    if (!hasKey) {
      store.setRefreshNow(null);
      if (store.source === "live" || store.live.status !== "off") store.resetToSnapshot();
      return;
    }
    const controller = new AbortController();
    const refreshNow = async () => {
      store.setLive({ status: "connecting", error: null });
      try {
        await fullFetch(controller.signal);
        useDataStore.getState().setLive({
          status:
            intervalMs(useSettingsStore.getState().liveInterval) === null ? "manual" : "waiting",
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        useDataStore.getState().setLive({ status: "error", error: errorText(error) });
      }
    };
    store.setRefreshNow(refreshNow);
    const poller = createPoller({
      poll: () => smallPoll(controller.signal),
      intervalMs: intervalMs(liveInterval),
      isHidden: () => document.visibilityState === "hidden",
      requestsToday: () => readRequestCount(storage()),
      onState: (status, nextAt) => useDataStore.getState().setLive({ status, nextAt }),
      onError: (error) => useDataStore.getState().setLive({ error: errorText(error) }),
    });
    const onVisibility = () => poller.visibilityChanged();
    document.addEventListener("visibilitychange", onVisibility);
    // Only the first activation in this tab pays for the 366-day fetch.
    const first = hadLiveData ? Promise.resolve() : refreshNow();
    void first.then(() => {
      if (!controller.signal.aborted && useDataStore.getState().live.status !== "error")
        poller.start();
    });
    return () => {
      controller.abort();
      poller.stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // hadLiveData is read once per activation on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasKey, keysLoaded, liveInterval, wanted]);

  return null;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const rows = useDataStore((s) => s.rows);
  const meta = useDataStore((s) => s.meta);
  const fetchedAt = useDataStore((s) => s.fetchedAt);
  const models = useDataStore((s) => s.models);
  const merge = useSettingsStore((s) => s.mergeVariants);
  const dataset = useMemo(
    () => (meta ? buildDataset({ rows, meta, models, fetchedAt, mergeVariants: merge }) : null),
    [rows, meta, models, fetchedAt, merge],
  );
  return (
    <DatasetContext.Provider value={dataset}>
      <DataLoader />
      {children}
    </DatasetContext.Provider>
  );
}

/**
 * The current dataset, or null while the snapshot loads. Calling it is what asks for the data:
 * the snapshot and catalogue are fetched lazily, on the first component that needs them.
 */
export function useDataset(): Dataset | null {
  useEffect(() => {
    useDataStore.getState().requestData();
  }, []);
  return useContext(DatasetContext);
}
