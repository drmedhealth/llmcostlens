import { describe, expect, it } from "vitest";

import { dataset } from "@/test/fixtures";

import {
  baseSlug,
  buildDataset,
  censored,
  companyIdOf,
  companyLabel,
  dateRange,
  familyOf,
  prettifyPrefix,
  prettifySlug,
  stripCompanyPrefix,
  stripDateTokens,
} from "./normalize";

describe("company mapping", () => {
  it("maps prefixes, aliases and the other bucket", () => {
    expect(companyIdOf("anthropic/claude-opus-5.5")).toBe("anthropic");
    expect(companyIdOf("meta-llama/llama-4")).toBe("meta");
    expect(companyIdOf("~openai/gpt-x")).toBe("openai");
    expect(companyIdOf("other")).toBe("other");
    expect(companyLabel("x-ai")).toBe("xAI");
    expect(companyLabel("motif-technologies")).toBe("Motif Technologies");
    expect(prettifyPrefix("ai21")).toBe("Ai21");
  });
});

describe("names", () => {
  it("strips variants, dates and company prefixes", () => {
    expect(baseSlug("openai/gpt-6-sol-20260922:free")).toBe("openai/gpt-6-sol");
    expect(baseSlug("moonshotai/kimi-k2.5-0127")).toBe("moonshotai/kimi-k2.5");
    expect(stripCompanyPrefix("Anthropic: Claude Opus 5.5")).toBe("Claude Opus 5.5");
    expect(prettifySlug("deepseek/deepseek-v4-flash-20260731")).toBe("DeepSeek V4 Flash");
    expect(prettifySlug("openai/gpt-6-sol-pro-20260922")).toBe("GPT 6 Sol Pro");
    expect(stripDateTokens("DeepSeek V4 Pro 0813 (free)")).toBe("DeepSeek V4 Pro");
  });
});

describe("families", () => {
  it.each([
    ["anthropic/claude-opus-5.5-20260921", "Claude Opus 5.5", "Claude Opus"],
    ["anthropic/claude-4.5-sonnet-20250929", "Claude Sonnet 4.5", "Claude Sonnet"],
    ["google/gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite", "Gemini 3.5 Flash"],
    ["openai/gpt-oss-120b", "gpt-oss-120b", "GPT-OSS"],
    ["deepseek/deepseek-r1", "DeepSeek R1", "DeepSeek R"],
    ["x-ai/grok-4.5", "Grok 4.5", "Grok 4"],
  ])("%s -> %s", (slug, name, family) => {
    expect(familyOf(slug, name)).toContain(family.split(" ")[0]);
    expect(familyOf(slug, name).length).toBeGreaterThan(2);
  });

  it("falls back to leading words for unknown lines", () => {
    expect(familyOf("acme/rocket-model-2", "Rocket Model 2")).toBe("Rocket Model");
  });
});

describe("buildDataset", () => {
  it("aligns every series to a continuous date axis", () => {
    const ds = dataset();
    expect(dateRange("2026-01-30", "2026-02-02")).toHaveLength(4);
    expect(ds.dates).toHaveLength(40);
    for (const s of ds.series) expect(s).toHaveLength(40);
    expect(ds.totals[0]).toBeCloseTo(1000 + 800 + 100 + 300);
  });

  it("merges :variants into the base model when asked", () => {
    const merged = dataset(true);
    const split = dataset(false);
    expect(merged.models.filter((m) => m.companyId === "openai")).toHaveLength(1);
    expect(split.models.filter((m) => m.companyId === "openai")).toHaveLength(2);
    const gpt = merged.models.find((m) => m.companyId === "openai");
    expect(gpt?.slugs).toHaveLength(2);
  });

  it("uses live catalogue names and prices, and falls back to slugs without them", () => {
    const withModels = dataset(true);
    const claude = withModels.models.find((m) => m.companyId === "anthropic");
    expect(claude?.name).toBe("Test Sonnet 5.5");
    expect(claude?.promptPrice).toBe(0.000002);
    const without = dataset(true, []);
    const bare = without.models.find((m) => m.companyId === "anthropic");
    expect(bare?.name).toBe("Claude Sonnet 5.5");
    expect(bare?.promptPrice).toBeNull();
    expect(without.models.find((m) => m.isOther)?.name).toBe("All other models");
  });
});

describe("variant merging (S14)", () => {
  it.each([
    ["openai/gpt-4.1-2025-04-14", "openai/gpt-4.1"],
    ["openai/gpt-5-2025-08-07", "openai/gpt-5"],
    ["anthropic/claude-sonnet-4-20250514", "anthropic/claude-sonnet-4"],
    ["deepseek/deepseek-chat-v3-0324:free", "deepseek/deepseek-chat-v3"],
    ["moonshotai/kimi-k2.5-0127", "moonshotai/kimi-k2.5"],
  ])("merges dated snapshots: %s -> %s", (slug, base) => {
    expect(baseSlug(slug)).toBe(base);
  });

  it.each([
    "mistralai/mistral-small-2501",
    "mistralai/mistral-small-2409",
    "qwen/qwen3-235b-a22b-2507",
    "x/model-4096",
    "x/model-1399",
  ])("keeps four digits that are not a month-day apart: %s", (slug) => {
    expect(baseSlug(slug)).toBe(slug);
  });

  it("does not merge different year-month releases into one key", () => {
    expect(baseSlug("mistralai/mistral-small-2501")).not.toBe(
      baseSlug("mistralai/mistral-small-2409"),
    );
  });
});

describe("partial current day (S1)", () => {
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const rows = [
    { date: "2026-12-04", model_permaslug: "a/x", total_tokens: 100 },
    { date: "2026-12-05", model_permaslug: "a/x", total_tokens: 110 },
    { date: "2026-12-05", model_permaslug: "other", total_tokens: 10 },
    { date: "2026-12-06", model_permaslug: "a/x", total_tokens: 13 },
    { date: "2026-12-06", model_permaslug: "a/new-today", total_tokens: 4 },
    { date: "2026-12-06", model_permaslug: "other", total_tokens: 2 },
  ];

  it("splits today (UTC) off the dataset, so no statistic can read it", () => {
    const ds = buildDataset({
      rows,
      meta: { as_of: "t" },
      models: [],
      now: day("2026-12-06") + 3 * 3_600_000,
    });
    expect(ds.today).toBe("2026-12-06");
    expect(ds.dates).toEqual(["2026-12-04", "2026-12-05"]);
    expect(ds.totals).toEqual([100, 120]);
    expect(ds.models.map((m) => m.key)).not.toContain("a/new-today");
    expect(ds.provisional?.date).toBe("2026-12-06");
    expect(ds.provisional?.total).toBe(19);
    const x = ds.models.findIndex((m) => m.key === "a/x");
    expect(ds.provisional?.series[x]).toBe(13);
  });

  it("has no provisional day once the day is over", () => {
    const ds = buildDataset({ rows, meta: { as_of: "t" }, models: [], now: day("2026-12-07") });
    expect(ds.dates.at(-1)).toBe("2026-12-06");
    expect(ds.provisional).toBeNull();
  });

  it("drops rows dated after today (a skewed clock)", () => {
    const ds = buildDataset({
      rows: [...rows, { date: "2026-12-09", model_permaslug: "a/x", total_tokens: 1 }],
      meta: { as_of: "t" },
      models: [],
      now: day("2026-12-06"),
    });
    expect(ds.provisional?.date).toBe("2026-12-06");
    expect(ds.dates.at(-1)).toBe("2026-12-05");
  });

  it("censored(): days outside the top 50 become gaps", () => {
    expect(censored([5, 0, 3])).toEqual([5, null, 3]);
  });
});

describe("merged keys and the catalogue", () => {
  it("takes a variant's expiry when the first variant is not catalogued", () => {
    const ds = buildDataset({
      rows: [
        { date: "2026-11-01", model_permaslug: "a/m-20250101", total_tokens: 1 },
        { date: "2026-11-01", model_permaslug: "a/m-20250601", total_tokens: 1 },
      ],
      meta: { as_of: "t" },
      models: [
        {
          id: "a/m-20250601",
          slug: "a/m-20250601",
          name: "M",
          created: null,
          context: null,
          prompt: null,
          completion: null,
          tokenizer: null,
          open: null,
          expires: "2027-02-01",
        },
        {
          id: "z/other",
          slug: "z/other",
          name: "Z",
          created: null,
          context: null,
          prompt: null,
          completion: null,
          tokenizer: null,
          open: null,
        },
      ],
      mergeVariants: true,
      now: Date.parse("2026-11-02T00:00:00Z"),
    });
    expect(ds.models[0]?.inCatalogue).toBe(true);
    expect(ds.models[0]?.expiresOn).toBe("2027-02-01");
  });
});
