import { describe, expect, it } from "vitest";

import { dataset } from "@/test/fixtures";

import { DEFAULT_PROMPT_SHARE, blendedPrice, clampShare, estimatedSpend, perMillion } from "./cost";
import { compact, longDate, pct, signedPct, signedPoints, usd } from "./format";
import { computeKpis, insights } from "./insights";
import { lifecycle, newEntrants } from "./lifecycle";
import { dailyShares, groupSeries, hhiSeries, lastDays, rankGroups, smoothedRanks } from "./series";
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
