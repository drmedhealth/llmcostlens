import { describe, expect, it } from "vitest";

import raw from "@/data/disclosures.json";

import {
  DISCLOSURES,
  SCOPE_LABELS,
  parseDisclosures,
  tokensPerDay,
  verifiedByCompany,
  type Disclosure,
} from "./disclosures";

const base: Disclosure = {
  id: "x",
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

  it("rejects entries with an unknown scope", () => {
    expect(() => parseDisclosures([{ ...base, scope: "everything" }])).toThrow();
  });
});
