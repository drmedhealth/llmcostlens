import { describe, expect, it } from "vitest";

import { MODELS, dataset } from "@/test/fixtures";

import { DEFAULT_PROMPT_SHARE, blendedPrice, clampShare, estimatedSpend, perMillion } from "./cost";
import { cappedSignedPct, compact, longDate, pct, signedPct, signedPoints, usd } from "./format";
import { computeKpis, insights } from "./insights";
import { lifecycle, newEntrants } from "./lifecycle";
import {
  dailyShares,
  groupSeries,
  hhiSeries,
  lastDays,
  observedMovingAverage,
  rankGroups,
  smoothedRanks,
} from "./series";
import { ANALYST_SYSTEM, analystUserMessage, buildSummary } from "./summary";

describe("cost", () => {
  const model = { promptPrice: 0.000002, completionPrice: 0.00001 };
  it("blends prompt and completion prices with p", () => {
    expect(DEFAULT_PROMPT_SHARE).toBe(0.8);
    expect(blendedPrice(model, 0.8)).toBeCloseTo(0.8 * 0.000002 + 0.2 * 0.00001);
    expect(blendedPrice(model, 1)).toBe(0.000002);
    expect(estimatedSpend(model, 1_000_000, 0)).toBeCloseTo(10);
    expect(perMillion(0.000002)).toBeCloseTo(2);
  });
  it("never treats a missing price as free", () => {
    expect(blendedPrice({ promptPrice: null, completionPrice: 1 }, 0.5)).toBeNull();
    expect(estimatedSpend({ promptPrice: 1, completionPrice: null }, 5, 0.5)).toBeNull();
    expect(clampShare(2)).toBe(1);
    expect(clampShare(Number.NaN)).toBe(DEFAULT_PROMPT_SHARE);
  });
});

describe("format", () => {
  it("formats compact numbers, money and percentages", () => {
    expect(compact(4.64e12)).toBe("4.64T");
    expect(compact(3.2e15)).toBe("3.20Q");
    expect(compact(null)).toBe("–");
    expect(usd(1234567)).toBe("$1.23M");
    expect(usd(2.5)).toBe("$2.50");
    expect(pct(0.1234)).toBe("12.3%");
    expect(signedPct(0.05)).toMatch(/^\+5\.0%$/);
    expect(signedPoints(-0.004)).toMatch(/0\.4 pp/);
    expect(longDate("2026-12-06")).toBe("6 Dec 2026");
  });

  it.each([
    [0, "0"],
    [9.994, "9.99"],
    [9.996, "10"],
    [999.4, "999"],
    [999.6, "1.00K"],
    [1234, "1.23K"],
    [9_996, "10.0K"],
    [99_960, "100K"],
    [999_499, "999K"],
    [999_999, "1.00M"],
    [999.6e9, "1.00T"],
    [999.4e15, "999Q"],
    [2.5e18, "2.50e18"],
    [-1234, "-1.23K"],
  ])("compact(%s) = %s (rounds before choosing the unit)", (value, text) => {
    expect(compact(value)).toBe(text);
  });

  it.each([
    [0, "$0"],
    [0.0042, "$0.0042"],
    [0.5, "$0.50"],
    [0.9999, "$1.00"],
    [12.345, "$12.35"],
    [999.99, "$999.99"],
    [999.999, "$1.00K"],
    [1234567, "$1.23M"],
  ])("usd(%s) = %s", (value, text) => {
    expect(usd(value)).toBe(text);
  });

  it("caps absurd growth for display", () => {
    expect(cappedSignedPct(15847.9)).toBe("> +999%");
    expect(cappedSignedPct(0.123)).toBe("+12.3%");
    expect(cappedSignedPct(-0.5)).toBe("−50.0%");
    expect(cappedSignedPct(null)).toBe("–");
  });
});

describe("observed moving average", () => {
  it("skips days outside the top 50 and leaves a gap with too few observed days", () => {
    expect(observedMovingAverage([10, 0, 10, 10, 10, 10, 10], 7)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      10,
    ]);
    expect(observedMovingAverage([10, 0, 0, 0, 0, 10, 10], 7)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(observedMovingAverage([2, 4, null, 6], 2, 1)).toEqual([null, 3, 4, 6]);
  });
});

describe("series", () => {
  const ds = dataset();
  it("groups by company and ranks a window", () => {
    const companies = groupSeries(ds, "company");
    expect(companies.map((c) => c.key).sort()).toEqual(["anthropic", "google", "openai", "other"]);
    const ranked = rankGroups(companies, lastDays(ds, 7));
    expect(ranked[0]?.key).toBe("anthropic");
    expect(ranked.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1);
  });
  it("daily shares sum to one", () => {
    const groups = groupSeries(ds, "company");
    const shares = dailyShares(groups, ds.totals);
    for (let d = 0; d < ds.dates.length; d++)
      expect(shares.reduce((a, s) => a + (s[d] ?? 0), 0)).toBeCloseTo(1);
  });
  it("HHI series and smoothed ranks line up with the dates", () => {
    const groups = groupSeries(ds, "company");
    expect(hhiSeries(groups, ds.dates.length)).toHaveLength(ds.dates.length);
    const { indices, ranks } = smoothedRanks(groups, lastDays(ds, 28), 7);
    expect(indices.at(-1)).toBe(ds.dates.length - 1);
    expect(ranks.get("anthropic")?.at(-1)).toBe(1);
  });
});

describe("lifecycle and entrants", () => {
  const ds = dataset();
  it("finds the late Google model as a new entrant", () => {
    const entrants = newEntrants(ds, 14);
    expect(entrants.map((e) => e.model.companyId)).toEqual(["google"]);
    // Google has no catalogue record in the fixture: only its top-50 entry is known.
    expect(entrants[0]?.basis).toBe("entered-top-50");
  });
  it("prefers the catalogue launch date: an old model re-entering the top 50 is not new", () => {
    const old = dataset(true, [
      ...MODELS,
      {
        id: "google/gemini-4-neon",
        slug: "google/gemini-4-neon-20261118",
        name: "Google: Neon",
        created: Date.UTC(2025, 0, 1) / 1000,
        context: null,
        prompt: null,
        completion: null,
        tokenizer: null,
        open: null,
      },
    ]);
    expect(newEntrants(old, 14)).toEqual([]);
    expect(insights(old).some((i) => i.kind === "entrant")).toBe(false);
  });
  it("reports launch, peak and censoring", () => {
    const i = ds.models.findIndex((m) => m.companyId === "anthropic");
    const life = lifecycle(ds.dates, ds.series[i] ?? [], ds.models[i]?.createdMs ?? null);
    expect(life.launchSource).toBe("created");
    expect(life.peakDate).toBe(ds.dates.at(-1));
    expect(life.halfLifeDays).toBeNull();
    const decay = lifecycle(["2026-01-01", "2026-01-02"], [0, 0], null);
    expect(decay.launchDate).toBeNull();
  });
});

describe("KPIs, insights and the analyst summary", () => {
  const ds = dataset();
  const w = lastDays(ds, 7);
  it("computes KPIs with spend over priced tokens only", () => {
    const k = computeKpis(ds, w, 0.8);
    expect(k.windowDays).toBe(7);
    expect(k.topCompany?.label).toBe("Anthropic");
    expect(k.estSpend).toBeGreaterThan(0);
    expect(k.pricedShare).toBeGreaterThan(0);
    expect(k.pricedShare).toBeLessThan(1);
    expect(k.hhi).toBeGreaterThan(0);
  });
  it("writes deterministic insights", () => {
    const list = insights(ds);
    expect(list[0]?.kind).toBe("leader");
    expect(list.some((i) => i.kind === "entrant")).toBe(true);
    expect(insights(ds)).toEqual(list);
  });
  it("builds a summary the model can only narrate", () => {
    const text = buildSummary(ds, w, 0.8);
    expect(text).toContain("Source: OpenRouter");
    expect(text).toContain("Anthropic");
    expect(text).toContain("tokenizers differ");
    expect(ANALYST_SYSTEM).toMatch(/Use only numbers that appear in the SUMMARY/);
    expect(analystUserMessage("S", " q ")).toBe("SUMMARY\nS\n\nQUESTION\nq");
  });
  it("says spend is unavailable without prices", () => {
    expect(buildSummary(dataset(true, []), w)).toContain("ESTIMATED SPEND: unavailable");
  });
});
