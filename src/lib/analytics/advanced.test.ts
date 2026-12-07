import { describe, expect, it } from "vitest";

import { buildDataset } from "@/lib/data/normalize";
import type { ModelRecord, RankingRow } from "@/lib/data/schemas";
import { dataset, DATES } from "@/test/fixtures";

import { binarySegmentation, noiseSigma, tokenRegimes } from "./changepoint";
import {
  MAX_COMPARE,
  bandsSeparate,
  compareEntries,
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
import { MAD_SCALE, detectAnomalies, mad, robustZ } from "./robust";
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

  it("flags a drop, and skips days whose window is mostly empty", () => {
    const drop = [10, 12, 10, 12, 10, 12, 10, 12, 0];
    expect(detectAnomalies(drop, 4)[0]?.direction).toBe("drop");
    expect(detectAnomalies([0, 0, 0, 0, 0, 0, 5, 0, 0, 900], 4)).toEqual([]);
  });
});

describe("changepoints (binary segmentation, BIC penalty)", () => {
  it("finds a single step: SSE 200 drops to 0, far above 2 ln 8 = 4.16", () => {
    const r = binarySegmentation([0, 0, 0, 0, 10, 10, 10, 10], { sigma: 1, minSegment: 2 });
    expect(r.changepoints).toEqual([4]);
    expect(r.penalty).toBeCloseTo(2 * Math.log(8), 10);
    expect(r.segments).toEqual([
      { start: 0, end: 3, mean: 0 },
      { start: 4, end: 7, mean: 10 },
    ]);
  });

  it("rejects a shift whose gain (SSE 2) is below the penalty (4.16)", () => {
    expect(
      binarySegmentation([0, 0, 0, 0, 1, 1, 1, 1], { sigma: 1, minSegment: 2 }).changepoints,
    ).toEqual([]);
  });

  it("splits recursively: 0,0,0,5,5,5,0,0,0 has changepoints at 3 and 6", () => {
    // Whole SSE 50; best first split gains 12.5 (tie at 3 and 6, first wins); the right part
    // [5,5,5,0,0,0] then gains 37.5 > 2 ln 9 = 4.39.
    const r = binarySegmentation([0, 0, 0, 5, 5, 5, 0, 0, 0], { sigma: 1, minSegment: 3 });
    expect(r.changepoints).toEqual([3, 6]);
    expect(r.segments.map((s) => s.mean)).toEqual([0, 5, 0]);
  });

  it("honours the minimum segment length and a flat series", () => {
    expect(binarySegmentation([0, 9, 0, 0], { sigma: 1, minSegment: 3 }).changepoints).toEqual([]);
    expect(binarySegmentation([3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3]).changepoints).toEqual([]);
  });

  it("estimates noise from first differences, falling back to the SD", () => {
    // diffs 1, 3, 2: median 2, |dev| 1, 1, 0 -> MAD 1 -> sigma = 1.4826 / sqrt 2.
    expect(noiseSigma([0, 1, 4, 6])).toBeCloseTo(MAD_SCALE / Math.SQRT2, 12);
    // diffs +-1 have MAD 0, so the sample SD sqrt(1.5 / 5) is used.
    expect(noiseSigma([0, 1, 0, 1, 0, 1])).toBeCloseTo(Math.sqrt(0.3), 12);
  });

  it("maps regimes back to the full series after leading zeros", () => {
    const values = [0, 0, ...new Array(10).fill(100), ...new Array(10).fill(10000)];
    const r = tokenRegimes(values);
    expect(r.changepoints).toContain(12);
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
    "a/newcat": (d) => (d >= DAYS - 7 ? 103 : 100),
    "a/dead": (d) => (d < DAYS - 9 ? 100 : 0),
    "a/sunset": (d) => (d >= DAYS - 7 ? 105 : 100),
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
        ...(slug === "a/sunset" ? { expires: "2027-01-15" } : {}),
      }),
    );
  return buildDataset({ rows, meta: { as_of: LAST }, models, mergeVariants: false });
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
  it("New: first seen in the last 14 days, or created in the catalogue within 14 days", () => {
    expect(status("a/new")).toBe("new");
    expect(map.get("a/new")?.reason).toContain("first seen");
    expect(status("a/newcat")).toBe("new");
    expect(map.get("a/newcat")?.reason).toContain("catalogue");
  });
  it("Sunsetting: an expiration date says when", () => {
    expect(status("a/sunset")).toBe("sunsetting");
    expect(map.get("a/sunset")?.reason).toBe("retires 2027-01-15");
    expect(map.get("a/sunset")?.retireDate).toBe("2027-01-15");
  });
  it("Retired: 7+ trailing zero days after having data, or absent from the catalogue", () => {
    expect(status("a/dead")).toBe("retired");
    expect(map.get("a/dead")?.retireDate).toBe(DATES[DAYS - 9]);
    expect(status("a/gone")).toBe("retired");
    expect(map.get("a/gone")?.reason).toContain("catalogue");
  });
  it("without a loaded catalogue nothing is retired for being absent", () => {
    const ds = lifecycleDataset();
    const noCat = buildDataset({
      rows: DATES.map((date) => ({ date, model_permaslug: "a/x", total_tokens: 5 })),
      meta: ds.meta,
      models: [],
    });
    expect(lifecycleStatuses(noCat)[0]?.status).toBe("stable");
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
