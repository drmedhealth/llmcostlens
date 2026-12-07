import { create } from "zustand";

import type { PollerState } from "@/lib/data/live";
import type { ModelRecord, RankingRow, RankingsMeta } from "@/lib/data/schemas";

export type LiveStatus = "off" | "connecting" | PollerState | "error";

export interface DataState {
  /**
   * True once a page asked for the rankings (a data route, or a component reading the
   * dataset). Until then nothing is fetched: static pages (privacy, terms, support, settings,
   * methodology, 404) never download the snapshot or contact openrouter.ai.
   */
  wanted: boolean;
  requestData: () => void;
  status: "loading" | "ready" | "error";
  error: string | null;
  rows: RankingRow[];
  meta: RankingsMeta | null;
  fetchedAt: string | null;
  /** OpenRouter's catalogue, looked up live (never shipped with the site). */
  models: ModelRecord[];
  modelsStatus: "loading" | "ready" | "error";
  /** Retries the catalogue lookup (set by the provider). */
  retryModels: (() => void) | null;
  source: "snapshot" | "live";
  live: {
    status: LiveStatus;
    /** When live data last arrived (ISO). */
    lastAt: string | null;
    /** Next scheduled poll (epoch ms). */
    nextAt: number | null;
    error: string | null;
    requestsToday: number;
  };
  /** Set by the provider while live mode is available; triggers a full 366-day refetch. */
  refreshNow: (() => Promise<void>) | null;

  setSnapshot: (input: {
    rows: RankingRow[];
    meta: RankingsMeta;
    fetchedAt: string | null;
  }) => void;
  setError: (message: string) => void;
  setModels: (models: ModelRecord[]) => void;
  setModelsStatus: (status: DataState["modelsStatus"]) => void;
  setRetryModels: (fn: (() => void) | null) => void;
  setLiveData: (rows: RankingRow[], meta: RankingsMeta) => void;
  setLive: (patch: Partial<DataState["live"]>) => void;
  setRefreshNow: (fn: (() => Promise<void>) | null) => void;
  /** Back to the shipped snapshot (key removed). */
  resetToSnapshot: () => void;
}

let snapshotBackup: { rows: RankingRow[]; meta: RankingsMeta; fetchedAt: string | null } | null =
  null;

export const useDataStore = create<DataState>()((set, get) => ({
  wanted: false,
  requestData: () => {
    if (!get().wanted) set({ wanted: true });
  },
  status: "loading",
  error: null,
  rows: [],
  meta: null,
  fetchedAt: null,
  models: [],
  modelsStatus: "loading",
  retryModels: null,
  source: "snapshot",
  live: { status: "off", lastAt: null, nextAt: null, error: null, requestsToday: 0 },
  refreshNow: null,

  setSnapshot: ({ rows, meta, fetchedAt }) => {
    snapshotBackup = { rows, meta, fetchedAt };
    set((state) => ({
      status: "ready",
      error: null,
      // Live data that arrived first wins over the snapshot.
      ...(state.source === "live" ? {} : { rows, meta, fetchedAt }),
    }));
  },
  setError: (message) => set({ status: "error", error: message }),
  setModels: (models) => set({ models, modelsStatus: "ready" }),
  setModelsStatus: (modelsStatus) => set({ modelsStatus }),
  setRetryModels: (retryModels) => set({ retryModels }),
  setLiveData: (rows, meta) =>
    set((state) => ({
      rows,
      meta,
      fetchedAt: new Date().toISOString(),
      source: "live",
      status: "ready",
      live: { ...state.live, lastAt: new Date().toISOString(), error: null },
    })),
  setLive: (patch) => set((state) => ({ live: { ...state.live, ...patch } })),
  setRefreshNow: (fn) => set({ refreshNow: fn }),
  resetToSnapshot: () =>
    set((state) => ({
      source: "snapshot",
      ...(snapshotBackup ?? {}),
      live: { ...state.live, status: "off", nextAt: null, error: null },
    })),
}));
