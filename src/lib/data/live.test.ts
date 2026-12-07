import { describe, expect, it } from "vitest";

import {
  DAILY_AUTO_LIMIT,
  MIN_INTERVAL_MS,
  backoffDelay,
  createPoller,
  incrementRequestCount,
  intervalMs,
  mergeRows,
  msUntilUtcMidnight,
  readRequestCount,
  type PollerState,
} from "./live";
import { DataError } from "./openrouter";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe("intervals", () => {
  it("offers 5/15/60 minutes or manual, never under 2 minutes", () => {
    expect(intervalMs("5")).toBe(300_000);
    expect(intervalMs("60")).toBe(3_600_000);
    expect(intervalMs("manual")).toBeNull();
    for (const v of ["5", "15", "60"] as const)
      expect(intervalMs(v) ?? 0).toBeGreaterThanOrEqual(MIN_INTERVAL_MS);
  });
});

describe("request counter", () => {
  it("counts per UTC day and resets the next day", () => {
    const s = memoryStorage();
    const day1 = Date.UTC(2026, 11, 6, 10);
    expect(readRequestCount(s, day1)).toBe(0);
    incrementRequestCount(s, day1);
    expect(incrementRequestCount(s, day1 + 1000)).toBe(2);
    expect(readRequestCount(s, Date.UTC(2026, 11, 7, 0, 1))).toBe(0);
    expect(readRequestCount(null)).toBe(0);
  });
});

describe("mergeRows", () => {
  it("replaces the fetched days and keeps older ones", () => {
    const old = [
      { date: "2026-12-04", model_permaslug: "a/b", total_tokens: 1 },
      { date: "2026-12-05", model_permaslug: "a/b", total_tokens: 2 },
    ];
    const fresh = [
      { date: "2026-12-05", model_permaslug: "a/b", total_tokens: 20 },
      { date: "2026-12-06", model_permaslug: "a/b", total_tokens: 30 },
    ];
    expect(mergeRows(old, fresh).map((r) => r.total_tokens)).toEqual([1, 20, 30]);
  });
});

describe("backoffDelay", () => {
  it("doubles per failure, caps, and respects Retry-After", () => {
    expect(backoffDelay(1000, 1, null)).toBe(1000);
    expect(backoffDelay(1000, 3, null)).toBe(4000);
    expect(backoffDelay(1000, 1, 90)).toBe(90_000);
    expect(backoffDelay(1000, 60, null)).toBeLessThan(1e9);
  });
});

/** Fake clock for the poller: timers run only when we advance. */
function harness(
  options: {
    interval?: number | null;
    hidden?: boolean;
    requests?: number;
    poll?: () => Promise<void>;
  } = {},
) {
  let now = 0;
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let id = 0;
  const states: PollerState[] = [];
  let polls = 0;
  const env = { hidden: options.hidden ?? false, requests: options.requests ?? 0 };
  const poller = createPoller({
    poll: async () => {
      polls += 1;
      await options.poll?.();
    },
    intervalMs: options.interval === undefined ? 300_000 : options.interval,
    isHidden: () => env.hidden,
    requestsToday: () => env.requests,
    onState: (s) => states.push(s),
    onError: () => undefined,
    setTimer: (fn, ms) => {
      timers.push({ at: now + ms, fn, id: ++id });
      return id;
    },
    clearTimer: (h) => {
      timers = timers.filter((t) => t.id !== h);
    },
    now: () => now,
  });
  const advance = async (ms: number) => {
    now += ms;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) t.fn();
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { poller, states, env, advance, polls: () => polls, pending: () => timers.length };
}

describe("createPoller", () => {
  it("polls on the interval", async () => {
    const h = harness();
    h.poller.start();
    expect(h.states.at(-1)).toBe("waiting");
    await h.advance(300_000);
    expect(h.polls()).toBe(1);
    await h.advance(300_000);
    expect(h.polls()).toBe(2);
  });

  it("does nothing automatically in manual mode", async () => {
    const h = harness({ interval: null });
    h.poller.start();
    expect(h.states.at(-1)).toBe("manual");
    expect(h.pending()).toBe(0);
  });

  it("pauses while hidden and resumes when visible", async () => {
    const h = harness();
    h.poller.start();
    h.env.hidden = true;
    h.poller.visibilityChanged();
    expect(h.states.at(-1)).toBe("paused-hidden");
    await h.advance(900_000);
    expect(h.polls()).toBe(0);
    h.env.hidden = false;
    h.poller.visibilityChanged();
    await h.advance(0);
    expect(h.polls()).toBe(1);
  });

  it(`stops auto-polling at ${DAILY_AUTO_LIMIT} requests`, async () => {
    const h = harness({ requests: DAILY_AUTO_LIMIT });
    h.poller.start();
    await h.advance(300_000);
    expect(h.polls()).toBe(0);
    expect(h.states.at(-1)).toBe("budget");
  });

  it("re-arms after the next UTC midnight once the daily budget resets", async () => {
    const h = harness({ requests: DAILY_AUTO_LIMIT });
    h.poller.start();
    await h.advance(300_000);
    expect(h.states.at(-1)).toBe("budget");
    // A timer stays pending for midnight (the harness clock starts at 1970-01-01T00:00Z).
    expect(h.pending()).toBe(1);
    h.env.requests = 0;
    await h.advance(86_400_000);
    expect(h.polls()).toBe(1);
  });

  it("counts the time to the next UTC midnight", () => {
    expect(msUntilUtcMidnight(Date.UTC(2026, 11, 6, 23, 0))).toBe(3_600_000);
    expect(msUntilUtcMidnight(Date.UTC(2026, 11, 6))).toBe(86_400_000);
  });

  it("backs off on 429 and stops on auth errors", async () => {
    const rate = harness({
      poll: async () => Promise.reject(new DataError("rate_limit", "slow down", 429, 600)),
    });
    rate.poller.start();
    await rate.advance(300_000);
    expect(rate.states.at(-1)).toBe("backoff");
    await rate.advance(300_000);
    expect(rate.polls()).toBe(1);
    await rate.advance(300_000);
    expect(rate.polls()).toBe(2);

    const auth = harness({
      poll: async () => Promise.reject(new DataError("auth", "bad key", 401)),
    });
    auth.poller.start();
    await auth.advance(300_000);
    expect(auth.states.at(-1)).toBe("stopped");
    await auth.advance(3_000_000);
    expect(auth.polls()).toBe(1);
  });
});
