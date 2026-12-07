import { describe, expect, it } from "vitest";

import raw from "@/data/disclosures.json";

import {
  DISCLOSURES,
  MAX_QUOTE_WORDS,
  NO_OFFICIAL_TOTALS,
  SCOPE_LABELS,
  disclosureCompanyId,
  estimateEntries,
  officialEntries,
  parseDisclosures,
  rateBasis,
  rateSeries,
  tokensPerDay,
  verifiedByCompany,
  wordCount,
  type Disclosure,
} from "./disclosures";

const base: Disclosure = {
  id: "x",
  kind: "official",
  company: "Acme",
  date: "2026-01-01",
  value: 30,
  unit: "tokens",
  period: "per_month",
  as_stated: "30 tokens a month",
  scope: "api_only",
  speaker: "",
  venue: "",
  source_url: "https://example.com/a",
  verified: true,
  notes: "",
};

describe("disclosures", () => {
  it("the shipped file parses and every entry has a scope label and source", () => {
    expect(parseDisclosures(raw).length).toBe(DISCLOSURES.length);
    for (const d of DISCLOSURES) {
      expect(SCOPE_LABELS[d.scope]).toBeTruthy();
      expect(d.source_url).toMatch(/^https:\/\//);
    }
  });

  it("normalises rates to tokens per day and leaves shares and totals alone", () => {
    expect(tokensPerDay({ value: 1440, period: "per_minute" })).toBe(1440 * 1440);
    expect(tokensPerDay({ value: 365.25, period: "per_year" })).toBeCloseTo(1);
    expect(tokensPerDay({ value: 38, period: "share_percent" })).toBeNull();
    expect(tokensPerDay({ value: 5, period: "cumulative" })).toBeNull();
  });

  it("shows only verified entries, grouped by company, newest first", () => {
    const groups = verifiedByCompany([
      base,
      { ...base, id: "y", date: "2026-02-01" },
      { ...base, id: "z", company: "Beta", verified: false },
    ]);
    expect(groups.map((g) => g.company)).toEqual(["Acme"]);
    expect(groups[0]?.entries.map((e) => e.id)).toEqual(["y", "x"]);
  });

  it("normalises a weekly total and the OpenRouter week is stored as per_week", () => {
    expect(tokensPerDay({ value: 70, period: "per_week" })).toBe(10);
    const week = DISCLOSURES.find((d) => d.id === "openrouter-2026-10-26-week");
    expect(week?.period).toBe("per_week");
    expect(tokensPerDay(week ?? base)).toBeCloseTo(194e12 / 7, 0);
  });

  it("keeps shares as percentages, never tokens", () => {
    for (const d of DISCLOSURES.filter((x) => x.period === "share_percent")) {
      expect(d.unit).toBe("percent");
      expect(d.value).toBeLessThanOrEqual(100);
      expect(tokensPerDay(d)).toBeNull();
    }
    expect(() =>
      parseDisclosures([{ ...base, period: "share_percent", unit: "tokens", value: 13 }]),
    ).toThrow();
  });

  it("separates official figures from analyst estimates", () => {
    const official = officialEntries(DISCLOSURES);
    const estimates = estimateEntries(DISCLOSURES);
    expect(official.length).toBe(47);
    expect(official.every((d) => d.kind === "official" && d.verified)).toBe(true);
    expect(estimates.length).toBeGreaterThan(0);
    expect(estimates.every((d) => d.kind === "estimate" && d.verified)).toBe(true);
    // Unconfirmed estimates stay in the file but are not shown.
    expect(DISCLOSURES.some((d) => d.kind === "estimate" && !d.verified)).toBe(true);
  });

  it("keeps every quote to 25 words or fewer", () => {
    expect(wordCount("  one two   three ")).toBe(3);
    for (const d of DISCLOSURES)
      expect(wordCount(d.as_stated)).toBeLessThanOrEqual(MAX_QUOTE_WORDS);
    expect(() => parseDisclosures([{ ...base, as_stated: "word ".repeat(26) }])).toThrow();
  });

  it("names the companies with no official totals and has none of their official entries", () => {
    expect(NO_OFFICIAL_TOTALS).toEqual(["Anthropic", "Meta", "xAI", "Mistral"]);
    for (const name of NO_OFFICIAL_TOTALS)
      expect(officialEntries(DISCLOSURES).some((d) => d.company.startsWith(name))).toBe(false);
  });

  it("builds one series per company + scope and tags instantaneous rates", () => {
    const series = rateSeries([
      base,
      { ...base, id: "b", date: "2025-06-01", scope: "api_only" },
      { ...base, id: "c", scope: "all_surfaces" },
      { ...base, id: "d", period: "cumulative" },
    ]);
    expect(series.map((s) => [s.scope, s.points.map((p) => p.d.id)])).toEqual([
      ["all_surfaces", ["c"]],
      ["api_only", ["b", "x"]],
    ]);
    expect(rateBasis({ period: "per_minute" })).toBe("instant");
    expect(rateBasis({ period: "per_month" })).toBe("average");
    expect(rateBasis({ period: "cumulative" })).toBeNull();
    expect(disclosureCompanyId("Google / Alphabet")).toBe("google");
    expect(disclosureCompanyId("Alibaba Cloud (Qwen)")).toBe("qwen");
    expect(disclosureCompanyId("Tencent (Hunyuan)")).toBe("other");
  });

  it("rejects entries with an unknown scope", () => {
    expect(() => parseDisclosures([{ ...base, scope: "everything" }])).toThrow();
  });
});
