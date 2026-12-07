import { describe, expect, it } from "vitest";

import { dataset } from "@/test/fixtures";

import {
  baseSlug,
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
