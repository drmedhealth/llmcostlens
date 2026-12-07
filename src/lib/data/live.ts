import { z } from "zod";

import { DataError } from "./openrouter";
import type { RankingRow } from "./schemas";

/**
 * Live mode budget. OpenRouter's Data API allows 500 requests a day per ACCOUNT, shared with
 * the daily GitHub refresh job, and 30 a minute per key. So live mode:
 * - fetches the full 366 days once (first load or a manual refresh),
 * - then polls only the last couple of days and merges them in,
 * - at a user-chosen interval (5 min default, never under 2 min),
 * - pauses while the tab is hidden, backs off on 429,
 * - and stops auto-polling once this browser has made 400 requests today (UTC).
 */
export const LIVE_INTERVALS = ["5", "15", "60", "manual"] as const;
export const LiveIntervalSchema = z.enum(LIVE_INTERVALS);
export type LiveInterval = z.infer<typeof LiveIntervalSchema>;
export const DEFAULT_LIVE_INTERVAL: LiveInterval = "5";
export const MIN_INTERVAL_MS = 2 * 60_000;
export const DAILY_AUTO_LIMIT = 400;
/**
 * Days re-fetched on each poll: today's partial day (kept apart as provisional by
 * `buildDataset`, never used in statistics) plus yesterday's late updates.
 */
export const POLL_WINDOW_DAYS = 2;
const MAX_BACKOFF_MS = 60 * 60_000;

export function intervalMs(choice: LiveInterval): number | null {
  if (choice === "manual") return null;
  return Math.max(MIN_INTERVAL_MS, Number(choice) * 60_000);
}

/** Milliseconds from `now` to the next UTC midnight (when the daily request counter resets). */
export function msUntilUtcMidnight(now: number): number {
  const next = Math.floor(now / 86_400_000 + 1) * 86_400_000;
  return next - now;
}

// ---------- Request counter (per UTC day, in localStorage) ----------

export const REQUEST_COUNT_KEY = "llmcostlens.liveRequests.v1";
const CounterSchema = z.object({ day: z.string(), count: z.number().int().nonnegative() });

export interface CounterStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function readRequestCount(storage: CounterStorage | null, now = Date.now()): number {
  if (!storage) return 0;
  try {
    const parsed = CounterSchema.safeParse(
      JSON.parse(storage.getItem(REQUEST_COUNT_KEY) ?? "null"),
    );
    return parsed.success && parsed.data.day === utcDay(now) ? parsed.data.count : 0;
  } catch {
    return 0;
  }
}

export function incrementRequestCount(storage: CounterStorage | null, now = Date.now()): number {
  const next = readRequestCount(storage, now) + 1;
  try {
    storage?.setItem(REQUEST_COUNT_KEY, JSON.stringify({ day: utcDay(now), count: next }));
  } catch {
    // A full or blocked storage only loses the counter, not the data.
  }
  return next;
}

// ---------- Merging a small window into the cached rows ----------

/** Replaces every row for the dates covered by `fresh` and keeps the rest; sorted by date. */
export function mergeRows(
  existing: readonly RankingRow[],
  fresh: readonly RankingRow[],
): RankingRow[] {
  if (fresh.length === 0) return [...existing];
  const freshDates = new Set(fresh.map((r) => r.date));
  return [...existing.filter((r) => !freshDates.has(r.date)), ...fresh].sort(
    (a, b) => a.date.localeCompare(b.date) || b.total_tokens - a.total_tokens,
  );
}

// ---------- Backoff ----------

/** Delay before the next try after `failures` consecutive rate-limit errors. */
export function backoffDelay(
  base: number,
  failures: number,
  retryAfterSeconds: number | null,
): number {
  const exponential = Math.min(MAX_BACKOFF_MS, base * 2 ** Math.max(0, failures - 1));
  return Math.max(exponential, (retryAfterSeconds ?? 0) * 1000);
}

// ---------- Poller ----------

export type PollerState =
  "idle" | "polling" | "waiting" | "paused-hidden" | "backoff" | "budget" | "manual" | "stopped";

export interface PollerDeps {
  /** Performs one poll. Throw DataError("rate_limit") to trigger backoff. */
  poll: () => Promise<void>;
  intervalMs: number | null;
  isHidden: () => boolean;
  /** Requests already made today; polling stops at DAILY_AUTO_LIMIT. */
  requestsToday: () => number;
  onState: (state: PollerState, nextAt: number | null) => void;
  onError: (error: unknown) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  now?: () => number;
}

export interface Poller {
  start(): void;
  stop(): void;
  /** Call on `visibilitychange`. */
  visibilityChanged(): void;
}

/** Schedules polls; never overlaps two requests; resumes when the tab becomes visible. */
export function createPoller(deps: PollerDeps): Poller {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const now = deps.now ?? Date.now;
  let timer: unknown = null;
  let running = false;
  let inFlight = false;
  let failures = 0;
  let dueAt: number | null = null;

  const clear = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const schedule = (ms: number, state: PollerState) => {
    clear();
    dueAt = now() + ms;
    deps.onState(state, dueAt);
    timer = setTimer(() => void tick(), ms);
  };

  const tick = async () => {
    timer = null;
    if (!running || inFlight) return;
    if (deps.intervalMs === null) {
      deps.onState("manual", null);
      return;
    }
    if (deps.isHidden()) {
      deps.onState("paused-hidden", null);
      return;
    }
    if (deps.requestsToday() >= DAILY_AUTO_LIMIT) {
      // The counter resets at UTC midnight: re-arm then (a second late, so the day has turned).
      schedule(msUntilUtcMidnight(now()) + 1000, "budget");
      return;
    }
    inFlight = true;
    deps.onState("polling", null);
    try {
      await deps.poll();
      failures = 0;
      if (running) schedule(deps.intervalMs, "waiting");
    } catch (error) {
      deps.onError(error);
      if (!running) return;
      if (error instanceof DataError && error.kind === "rate_limit") {
        failures += 1;
        schedule(backoffDelay(deps.intervalMs, failures, error.retryAfter), "backoff");
      } else if (error instanceof DataError && error.kind === "auth") {
        running = false;
        deps.onState("stopped", null);
      } else {
        schedule(deps.intervalMs, "waiting");
      }
    } finally {
      inFlight = false;
    }
  };

  return {
    start() {
      running = true;
      failures = 0;
      if (deps.intervalMs === null) {
        deps.onState("manual", null);
        return;
      }
      schedule(deps.intervalMs, "waiting");
    },
    stop() {
      running = false;
      clear();
      deps.onState("stopped", null);
    },
    visibilityChanged() {
      if (!running || deps.intervalMs === null) return;
      if (deps.isHidden()) {
        clear();
        deps.onState("paused-hidden", null);
      } else if (timer === null && !inFlight) {
        // Poll now if the next one was due while hidden, else wait out the remainder.
        const remaining = dueAt === null ? 0 : Math.max(0, dueAt - now());
        schedule(remaining, "waiting");
      }
    },
  };
}
