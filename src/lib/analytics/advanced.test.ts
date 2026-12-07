import { describe, expect, it } from "vitest";

import { buildDataset } from "@/lib/data/normalize";
import type { ModelRecord, RankingRow } from "@/lib/data/schemas";
import { dataset, DATES } from "@/test/fixtures";

import { residualSigma, segmentTrend, tokenRegimes } from "./changepoint";
import {
  MAX_COMPARE,
  MIN_DAYS_IN_TOP,
  MIN_HISTORY_DAYS,
  bandsSeparate,
  compareEntries,
  growthIneligibility,
  growthWithBand,
  indexedGrowth,
  parseModelParam,
  verdict,
  type CompareEntry,
} from "./compare";
import { concentration, gini, topShare } from "./concentration";
import { decomposeGrowth, launchCohorts, launchMonth, monthLabel } from "./decompose";
import { STATUS_RULES, lifecycleStatuses, statusMap, trailingZeroRun } from "./lifecycle";
import {
  averageRanks,
  blockBootstrapMean,
  mulberry32,
  pearson,
  quantile,
  seedFrom,
  spearman,
} from "./resample";
import { MAD_SCALE, detectAnomalies, mad, robustZ, topExits } from "./robust";
import { lastDays } from "./series";

describe("robust statistics", () => {
  it("MAD of 1,2,3,4,100 is 1 (median 3; |deviations| 2,1,0,1,97 have median 1)", () => {
    expect(mad([1, 2, 3, 4, 100])).toBe(1);
    expect(mad([])).toBe(0);
  });

  it("robust z = (x - median) / (1.4826 MAD); null on a flat reference", () => {
    // (10 - 3) / 1.4826 = 4.7214...
    expect(robustZ(10, [1, 2, 3, 4, 100])).toBeCloseTo(7 / MAD_SCALE, 6);
    expect(robustZ(10, [5, 5, 5])).toBeNull();
  });

  it("flags only the spike, against the trailing window that excludes the day itself", () => {
    // Reference for day 8 is ln(11), ln(13), ln(11), ln(13): median 2.4814, MAD 0.0835.
    // ln(1001) = 6.9088, so z = (6.9088 - 2.4814) / (1.4826 * 0.0835) = 35.76.
    const values = [10, 12, 10, 12, 10, 12, 10, 12, 1000, 10];
    const found = detectAnomalies(values, 4);
    expect(found).toHaveLength(1);
    expect(found[0]?.index).toBe(8);
    expect(found[0]?.direction).toBe("spike");
    const med = (Math.log(11) + Math.log(13)) / 2;
    const z = (Math.log(1001) - med) / (MAD_SCALE * ((Math.log(13) - Math.log(11)) / 2));
    expect(found[0]?.z).toBeCloseTo(z, 6);
    expect(found[0]?.z).toBeCloseTo(35.76, 1);
    expect(found[0]?.expected).toBeCloseTo(Math.expm1(med), 6);
  });

  it("flags a real drop, and skips days whose window is mostly unobserved", () => {
    const drop = [10, 12, 10, 12, 10, 12, 10, 12, 1];
    expect(detectAnomalies(drop, 4)[0]?.direction).toBe("drop");
    expect(detectAnomalies([0, 0, 0, 0, 0, 0, 5, 0, 0, 900], 4)).toEqual([]);
  });

  it("treats days outside the top 50 (0 or null) as censored: never flagged, never a reference", () => {
    // Leaving the top 50 (0) is not a collapse.
    expect(detectAnomalies([10, 12, 10, 12, 10, 12, 10, 12, 0], 4)).toEqual([]);
    expect(detectAnomalies([10, 12, 10, 12, 10, 12, 10, 12, null], 4)).toEqual([]);
    // A gap inside the reference window does not drag the median down: back at 11 is normal.
    expect(detectAnomalies([10, 12, 10, 12, 0, 0, 10, 12, 11], 4)).toEqual([]);
    // A long stretch outside the top 50 then a return is not a spike either.
    expect(detectAnomalies([10, 12, 0, 0, 0, 0, 0, 0, 0, 11], 4)).toEqual([]);
  });

  it("lists the days a series left the top 50", () => {
    expect(topExits([5, 5, 0, 0, 7, null, 3])).toEqual([2, 5]);
    expect(topExits([0, 0, 5])).toEqual([]);
  });
});

/** Seeded Gaussian noise for reproducible series. */
function noise(seed: number): () => number {
  const rand = mulberry32(seed);
  return () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
}

describe("changepoints (segmented trend, BIC penalty)", () => {
  it("a smooth exponential (2%/day, 5% noise) has no changepoints", () => {
    const g = noise(11);
    const values = Array.from({ length: 366 }, (_, t) => 1e9 * Math.exp(0.02 * t + 0.05 * g()));
    expect(tokenRegimes(values).changepoints).toEqual([]);
    // Exact exponential, no noise: one regime too.
    const exact = Array.from({ length: 120 }, (_, t) => 1e6 * Math.exp(0.03 * t));
    expect(tokenRegimes(exact).changepoints).toEqual([]);
    // Several seeds: still none.
    for (const seed of [1, 2, 3, 4, 5]) {
      const n = noise(seed);
      const v = Array.from({ length: 200 }, (_, t) => 1e8 * Math.exp(0.015 * t + 0.08 * n()));
      expect(tokenRegimes(v).changepoints).toEqual([]);
    }
  });

  it("finds a true level shift", () => {
    const g = noise(21);
    const values = Array.from({ length: 200 }, (_, t) =>
      Math.exp(20 + (t >= 120 ? 0.7 : 0) + 0.005 * t + 0.05 * g()),
    );
    const r = tokenRegimes(values);
    expect(r.changepoints).toHaveLength(1);
    expect(Math.abs((r.changepoints[0] ?? 0) - 120)).toBeLessThanOrEqual(2);
    expect((r.segments[1]?.intercept ?? 0) - (r.segments[0]?.intercept ?? 0)).toBeGreaterThan(0.5);
  });

  it("finds a change in growth rate (flat, then +3%/day)", () => {
    const g = noise(31);
    const values = Array.from({ length: 240 }, (_, t) =>
      Math.exp(18 + (t >= 150 ? 0.03 * (t - 150) : 0) + 0.04 * g()),
    );
    const r = tokenRegimes(values);
    expect(r.changepoints).toHaveLength(1);
    expect(Math.abs((r.changepoints[0] ?? 0) - 150)).toBeLessThanOrEqual(6);
    expect(Math.abs(r.segments[0]?.slope ?? 1)).toBeLessThan(0.002);
    expect(r.segments[1]?.slope ?? 0).toBeCloseTo(0.03, 2);
  });

  it("fits each regime as a line: a perfect step-and-slope series is recovered exactly", () => {
    const values = [
      ...Array.from({ length: 6 }, (_, t) => 1 + 0.5 * t),
      ...Array.from({ length: 6 }, (_, t) => 20 - t),
    ];
    const r = segmentTrend(values, { sigma: 0.1, minSegment: 3 });
    expect(r.changepoints).toEqual([6]);
    expect(r.segments[0]?.slope).toBeCloseTo(0.5, 10);
    expect(r.segments[0]?.intercept).toBeCloseTo(1, 10);
    expect(r.segments[1]?.slope).toBeCloseTo(-1, 10);
    expect(r.segments[1]?.intercept).toBeCloseTo(20, 10);
    // BIC: 3 parameters per change.
    expect(r.penalty).toBeCloseTo(3 * Math.log(12) * 0.01, 10);
  });

  it("keeps a change only when it beats the penalty", () => {
    // A 0.1 jump against sigma 1 is noise.
    const tiny = [...new Array(10).fill(0), ...new Array(10).fill(0.1)];
    expect(segmentTrend(tiny, { sigma: 1, minSegment: 5 }).changepoints).toEqual([]);
    const flat = new Array(30).fill(3);
    expect(segmentTrend(flat).changepoints).toEqual([]);
    expect(segmentTrend([1, 2, 3], { minSegment: 14 }).changepoints).toEqual([]);
  });

  it("skips missing days (outside the top 50) instead of reading them as zero", () => {
    const values = Array.from({ length: 120 }, (_, t) =>
      t % 9 === 4 ? 0 : 1e7 * Math.exp(0.01 * t),
    );
    const r = tokenRegimes(values);
    expect(r.changepoints).toEqual([]);
    expect(r.segments[0]?.slope).toBeCloseTo(0.01, 8);
  });

  it("robust sigma: MAD of residuals, widened for positive lag-1 autocorrelation", () => {
    // Residuals around one line alternate about +-1: MAD about 1, negative rho, so no widening.
    const alt = Array.from({ length: 20 }, (_, t) => (t % 2 ? 1 : -1));
    const expected = MAD_SCALE * Math.sqrt(20 / 18);
    expect(Math.abs(residualSigma(alt, [], 2) - expected) / expected).toBeLessThan(0.02);
    // A slow wave has strongly positive rho and is widened.
    const wave = Array.from({ length: 60 }, (_, t) => Math.sin(t / 6));
    const raw = MAD_SCALE * mad(wave.map((v) => v)) * Math.sqrt(60 / 58);
    expect(residualSigma(wave, [], 2)).toBeGreaterThan(raw);
  });

  it("maps regimes back to the full series after leading zeros", () => {
    const g = noise(41);
    const values = [
      0,
      0,
      ...Array.from({ length: 40 }, () => 100 * Math.exp(0.02 * g())),
      ...Array.from({ length: 40 }, () => 10000 * Math.exp(0.02 * g())),
    ];
    const r = tokenRegimes(values);
    expect(r.changepoints).toEqual([42]);
    expect(r.segments[0]?.start).toBe(2);
  });
});

describe("concentration", () => {
  it("top-k share", () => {
    expect(topShare([5, 3, 2], 1)).toBe(0.5);
    expect(topShare([5, 3, 2], 2)).toBeCloseTo(0.8, 12);
    expect(topShare([5, 3, 2], 3)).toBe(1);
    expect(topShare([], 1)).toBe(0);
  });

  it("Gini: equal = 0; [1,3] = 0.25; [1,2,3,4] = 0.25 (sum |xi - xj| / 2 n^2 mean)", () => {
    expect(gini([1, 1, 1, 1])).toBe(0);
    expect(gini([1, 3])).toBeCloseTo(0.25, 12);
    expect(gini([4, 1, 3, 2])).toBeCloseTo(0.25, 12);
    expect(gini([0, 0, 10])).toBe(0);
  });

  it("bundles HHI, top-1, top-3, Gini and n", () => {
    const c = concentration([50, 30, 20, 0]);
    expect(c.hhi).toBeCloseTo(3800, 8);
    expect(c.top1).toBe(0.5);
    expect(c.top3).toBe(1);
    expect(c.n).toBe(3);
  });
});

describe("resampling and rank correlation", () => {
  it("seeded generator is deterministic and in [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(xs).toEqual(Array.from({ length: 5 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seedFrom("a")).not.toBe(seedFrom("b"));
  });

  it("type-7 quantile", () => {
    expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0.9)).toBeCloseTo(3.7, 12);
  });

  it("block bootstrap is reproducible and collapses on constant data", () => {
    expect(blockBootstrapMean([2, 2, 2, 2])).toEqual({ estimate: 2, lower: 2, upper: 2 });
    const data = [1, 5, 2, 8, 3, 9, 4, 7, 6, 0, 2, 4];
    const one = blockBootstrapMean(data, { seed: 7, block: 3 });
    expect(blockBootstrapMean(data, { seed: 7, block: 3 })).toEqual(one);
    expect(one?.lower).toBeLessThan(one?.estimate ?? 0);
    expect(one?.upper).toBeGreaterThan(one?.estimate ?? 0);
  });

  it("average ranks share ties", () => {
    expect(averageRanks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
  });

  it("Spearman: 1, -1 and 1 - 6 sum d^2 / n(n^2 - 1) = 0.8", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1, 12);
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1, 12);
    expect(spearman([1, 2, 3, 4, 5], [2, 1, 4, 3, 5])).toBeCloseTo(0.8, 12);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
  });
});

describe("growth decomposition and cohorts", () => {
  it("contributions add up to total growth", () => {
    const groups = [
      {
        key: "a",
        label: "A",
        companyId: "a",
        company: "A",
        members: [],
        values: [...new Array(7).fill(10), ...new Array(7).fill(20)],
      },
      {
        key: "b",
        label: "B",
        companyId: "b",
        company: "B",
        members: [],
        values: new Array(14).fill(10),
      },
    ];
    const d = decomposeGrowth(groups, { start: 0, end: 13 });
    expect(d.totalBefore).toBe(20);
    expect(d.totalAfter).toBe(30);
    expect(d.growth).toBe(0.5);
    expect(d.items.map((i) => [i.key, i.contribution])).toEqual([
      ["a", 0.5],
      ["b", 0],
    ]);
  });

  it("pools small contributors into one row", () => {
    const groups = ["a", "b", "c"].map((k, i) => ({
      key: k,
      label: k,
      companyId: k,
      company: k,
      members: [],
      values: [1, 1, 1 + i, 1 + i],
    }));
    const d = decomposeGrowth(groups, { start: 0, end: 3 }, 1);
    expect(d.items).toHaveLength(2);
    expect(d.items[1]?.label).toBe("All others (2)");
    expect(d.items.reduce((s, i) => s + i.contribution, 0)).toBeCloseTo(d.growth ?? 0, 12);
  });

  it("groups by launch month, catalogue date first, first-seen otherwise", () => {
    const ds = dataset();
    const google = ds.models.findIndex((m) => m.companyId === "google");
    expect(launchMonth(ds, google)).toBe("2026-10");
    expect(monthLabel("2026-09")).toBe("Sep 2026");
    const cohorts = launchCohorts(ds);
    expect(cohorts.map((c) => c.key)).toEqual(["2026-09", "2026-10"]);
    expect(cohorts[0]?.shares[0]).toBe(1);
    const a30 = 1000 * Math.exp(0.05 * 30);
    expect(cohorts[1]?.shares[30]).toBeCloseTo(500 / (a30 + 900 + 500), 10);
  });
});

// ---------- Lifecycle status ----------

const DAYS = 40;
const LAST = DATES[DAYS - 1] ?? "";
function record(slug: string, extra: Partial<ModelRecord> = {}): ModelRecord {
  return {
    id: slug,
    slug,
    name: slug,
    created: Date.UTC(2026, 0, 1) / 1000,
    context: null,
    prompt: null,
    completion: null,
    tokenizer: null,
    open: null,
    ...extra,
  };
}
function lifecycleDataset() {
  const series: Record<string, (d: number) => number> = {
    "a/stable": () => 100,
    "a/up": (d) => (d >= DAYS - 7 ? 110 : 100),
    "a/down": (d) => (d >= DAYS - 7 ? 90 : 100),
    "a/rising": (d) => (d >= DAYS - 7 ? 1000 : 95),
    "a/new": (d) => (d >= DAYS - 5 ? 50 : 0),
    "a/reentry": (d) => (d >= DAYS - 5 ? 50 : 0),
    "a/newcat": (d) => (d >= DAYS - 7 ? 103 : 100),
    "a/dead": (d) => (d < DAYS - 9 ? 100 : 0),
    "a/sunset": (d) => (d >= DAYS - 7 ? 105 : 100),
    "a/sunsetout": (d) => (d < DAYS - 9 ? 100 : 0),
    "a/expired": (d) => (d < DAYS - 3 ? 100 : 0),
    "a/gone": (d) => (d >= DAYS - 7 ? 97 : 100),
  };
  const rows: RankingRow[] = [];
  DATES.forEach((date, d) => {
    for (const [slug, f] of Object.entries(series))
      if (f(d) > 0) rows.push({ date, model_permaslug: slug, total_tokens: f(d) });
  });
  const lastMs = Date.parse(`${LAST}T00:00:00Z`);
  const models = Object.keys(series)
    .filter((s) => s !== "a/gone")
    .map((slug) =>
      record(slug, {
        ...(slug === "a/newcat" ? { created: (lastMs - 5 * 86_400_000) / 1000 } : {}),
        // No catalogue launch date: only its first day in the rankings is known.
        ...(slug === "a/new" ? { created: null } : {}),
        ...(slug === "a/sunset" || slug === "a/sunsetout" ? { expires: "2027-01-15" } : {}),
        ...(slug === "a/expired" ? { expires: DATES[DAYS - 10] ?? "" } : {}),
      }),
    );
  return buildDataset({
    rows,
    meta: { as_of: LAST },
    models,
    mergeVariants: false,
    now: lastMs + 86_400_000 + 3_600_000,
  });
}

describe("lifecycle status rules", () => {
  const map = statusMap(lifecycleStatuses(lifecycleDataset()));
  const status = (k: string) => map.get(k)?.status;

  it("Stable when no rule fires", () => {
    expect(status("a/stable")).toBe("stable");
    expect(status("a/up")).toBe("stable");
    expect(status("a/down")).toBe("stable");
  });
  it("Rising: robust growth z > 2 and a better rank", () => {
    const s = map.get("a/rising");
    expect(s?.status).toBe("rising");
    expect(s?.growthZ ?? 0).toBeGreaterThan(STATUS_RULES.risingZ);
    expect((s?.rankNow ?? 99) < (s?.rankBefore ?? 0)).toBe(true);
  });
  it("New: created in the catalogue within 14 days, else (no date) entered the top 50", () => {
    expect(status("a/new")).toBe("new");
    expect(map.get("a/new")?.reason).toContain("entered the top 50");
    expect(status("a/newcat")).toBe("new");
    expect(map.get("a/newcat")?.reason).toContain("catalogue");
  });
  it("an old catalogued model re-entering the top 50 is not New", () => {
    expect(status("a/reentry")).toBe("stable");
  });
  it("Sunsetting: an expiration date says when", () => {
    expect(status("a/sunset")).toBe("sunsetting");
    expect(map.get("a/sunset")?.reason).toBe("retires 2027-01-15");
    expect(map.get("a/sunset")?.retireDate).toBe("2027-01-15");
  });
  it("Retired: absent from the live catalogue", () => {
    expect(status("a/gone")).toBe("retired");
    expect(map.get("a/gone")?.reason).toContain("catalogue");
  });
  it("Retired: an announced expiration date that has passed", () => {
    expect(status("a/expired")).toBe("retired");
    expect(map.get("a/expired")?.retireDate).toBe(DATES[DAYS - 10]);
    expect(map.get("a/expired")?.reason).toContain("has passed");
  });
  it("catalogued + 7 days outside the top 50 is Below top 50, never Retired", () => {
    expect(status("a/dead")).toBe("below-top-50");
    expect(map.get("a/dead")?.reason).toContain("not ended");
    expect(map.get("a/dead")?.retireDate).toBeNull();
    expect(map.get("a/dead")?.lastSeen).toBe(DATES[DAYS - 10]);
  });
  it("expiring + 7 days outside the top 50 is Sunsetting (the expiry rule comes first)", () => {
    expect(status("a/sunsetout")).toBe("sunsetting");
    expect(map.get("a/sunsetout")?.retireDate).toBe("2027-01-15");
  });
  it("without a catalogue: never Retired; 7 days outside the top 50 is Status unknown", () => {
    const ds = lifecycleDataset();
    const rows = DATES.flatMap((date, d) => [
      { date, model_permaslug: "a/x", total_tokens: 5 },
      ...(d < DAYS - 9 ? [{ date, model_permaslug: "a/y", total_tokens: 5 }] : []),
    ]);
    const noCat = buildDataset({ rows, meta: ds.meta, models: [] });
    const m = statusMap(lifecycleStatuses(noCat));
    expect(m.get("a/x")?.status).toBe("stable");
    expect(m.get("a/y")?.status).toBe("unknown");
    expect(m.get("a/y")?.reason).toContain("catalogue is unavailable");
    expect([...m.values()].some((s) => s.status === "retired")).toBe(false);
  });
  it("counts the trailing zero run", () => {
    expect(trailingZeroRun([1, 0, 0])).toBe(2);
    expect(trailingZeroRun([0, 1])).toBe(0);
  });
});

describe("compare", () => {
  it("parses ?m= into at most four unique keys", () => {
    expect(parseModelParam("a, b,a,,c,d,e")).toEqual(["a", "b", "c", "d"]);
    expect(parseModelParam(null)).toEqual([]);
    expect(MAX_COMPARE).toBe(4);
  });

  it("indexes the 7-day average to the launch week (= 100)", () => {
    // First full week averages 10; the next day's average is (6 * 10 + 17) / 7 = 11.
    const indexed = indexedGrowth([0, 0, 10, 10, 10, 10, 10, 10, 10, 17]);
    expect(indexed).toHaveLength(2);
    expect(indexed[0]).toBe(100);
    expect(indexed[1]).toBeCloseTo(110, 10);
    expect(indexedGrowth([0, 0])).toEqual([]);
  });

  it("growth band: flat series is 0 with a zero-width band; doubling weekly is ~ +100%", () => {
    const flat = growthWithBand(new Array(40).fill(1000), 39, "k");
    expect(flat).toEqual({ weekly: 0, lower: 0, upper: 0, n: 28 });
    const doubling = Array.from({ length: 40 }, (_, t) => 1e6 * 2 ** (t / 7));
    const g = growthWithBand(doubling, 39, "k");
    expect(g?.weekly).toBeCloseTo(1, 4);
    expect(g?.lower).toBeCloseTo(1, 4);
    expect(growthWithBand([1, 2, 3], 2, "k")).toBeNull();
  });

  it("is deterministic and writes a verdict from code", () => {
    const ds = dataset();
    const w = lastDays(ds, 30);
    const indices = [0, 1];
    const a = compareEntries(ds, indices, w);
    expect(compareEntries(ds, indices, w)).toEqual(a);
    const lines = verdict(a);
    expect(lines[0]).toContain("carries the most tokens");
    expect(lines.join(" ")).toMatch(/growing fastest|too close to call/);
    expect(verdict(a.slice(0, 1))).toEqual(["Pick at least two models to compare."]);
  });

  it("calls growth only when the 90% bands do not overlap", () => {
    const g = (weekly: number, lower: number, upper: number) => ({ weekly, lower, upper, n: 28 });
    expect(bandsSeparate(g(0.5, 0.4, 0.6), g(0.1, 0, 0.2))).toBe(true);
    expect(bandsSeparate(g(0.5, 0.1, 0.6), g(0.1, 0, 0.2))).toBe(false);
    const entry = (key: string, growth: ReturnType<typeof g>): CompareEntry => ({
      key,
      name: key,
      companyId: "x",
      company: "X",
      index: 0,
      windowTokens: 10,
      share: 0.1,
      growth,
      rank: 1,
      promptPrice: null,
      completionPrice: null,
    });
    expect(
      verdict([entry("A", g(0.5, 0.4, 0.6)), entry("B", g(-0.3, -0.4, -0.2))]).join(" "),
    ).toContain("B is shrinking");
  });
});

describe("compare growth gating (S2) and verdict copy (N2)", () => {
  const steady = (n: number, start = 0) =>
    Array.from({ length: n }, (_, t) => (t < start ? 0 : 1e6 * Math.exp(0.01 * t)));

  it("a model launched 15 days ago is too new: no growth, no band", () => {
    const launched = steady(60, 45);
    expect(growthWithBand(launched, 59, "k")).toBeNull();
    expect(growthIneligibility(launched, 59)).toContain("15 days of history");
  });

  it(`needs ${MIN_HISTORY_DAYS} days of history and ${MIN_DAYS_IN_TOP} of the last 28 in the top 50`, () => {
    const flicker = steady(60).map((v, t) => (t > 31 && t % 3 === 0 ? 0 : v));
    expect(growthIneligibility(flicker, 59)).toContain("of the last 28 days in the top 50");
    expect(growthWithBand(flicker, 59, "k")).toBeNull();
    expect(growthIneligibility(steady(60), 59)).toBeNull();
  });

  it("skips pairs with a day outside the top 50 instead of reading ln(1e9) growth", () => {
    // In the top 50 on most days, briefly out: growth stays ~ +7.25% a week (1% a day).
    const values = steady(60).map((v, t) => (t === 50 || t === 55 ? 0 : v));
    const g = growthWithBand(values, 59, "k");
    expect(g?.weekly).toBeCloseTo(Math.exp(0.07) - 1, 6);
    // 28 days minus t = 50, 55 (out) and 57 (its week-earlier day 50 is out).
    expect(g?.n).toBe(25);
  });

  const entry = (
    key: string,
    growth: { weekly: number; lower: number; upper: number; n: number } | null,
    price: [number, number] | null = null,
  ): CompareEntry => ({
    key,
    name: key,
    companyId: "x",
    company: "X",
    index: 0,
    windowTokens: 10,
    share: 0.1,
    growth,
    rank: 1,
    promptPrice: price?.[0] ?? null,
    completionPrice: price?.[1] ?? null,
  });

  it("when every model shrinks it says so, never 'highest growth' for a negative number", () => {
    const lines = verdict([
      entry("A", { weekly: -0.015, lower: -0.03, upper: 0, n: 28 }),
      entry("B", { weekly: -0.05, lower: -0.07, upper: -0.03, n: 28 }),
    ]).join(" ");
    expect(lines).toContain("All of these models are shrinking; A is shrinking least");
    expect(lines).not.toContain("highest weekly growth");
  });

  it("caps absurd percentages and names models too new to estimate", () => {
    const lines = verdict([
      entry("A", { weekly: 15847, lower: 2, upper: 6.3e7, n: 28 }),
      entry("B", { weekly: 0.1, lower: 0.05, upper: 0.15, n: 28 }),
      entry("C", null),
    ]).join(" ");
    expect(lines).toContain("> +999%");
    expect(lines).not.toContain("1584700");
    expect(lines).toContain("C is too new to estimate growth");
  });

  it("price line uses the user's prompt share and reads as 'costs N× as much'", () => {
    const lines = verdict([entry("A", null, [1, 1]), entry("B", null, [1, 5])], 0.5).join(" ");
    expect(lines).toContain("B costs 3.0× as much per token (50% prompt, 50% completion blend)");
    expect(lines).not.toContain("cheaper per token");
  });
});
