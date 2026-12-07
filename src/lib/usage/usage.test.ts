import { describe, expect, it } from "vitest";

import type { ModelRecord } from "@/lib/data/schemas";

import { matchModel, suggestSavings, summarize, usageTips } from "./analyze";
import {
  detectColumns,
  guessWideMetric,
  looksWide,
  parseCsv,
  parseDay,
  parseNumber,
  toRecords,
  wideToRecords,
} from "./csv";

const rec = (
  id: string,
  name: string,
  prompt: number,
  completion: number,
  extra: Partial<ModelRecord> = {},
): ModelRecord => ({
  id,
  slug: id,
  name,
  created: null,
  context: 200_000,
  prompt: prompt / 1e6,
  completion: completion / 1e6,
  tokenizer: null,
  open: null,
  ...extra,
});

const CATALOGUE = [
  rec("anthropic/claude-opus-5.5", "Anthropic: Claude Opus 5.5", 15, 75),
  rec("anthropic/claude-sonnet-5.5", "Anthropic: Claude Sonnet 5.5", 3, 15),
  rec("anthropic/claude-haiku-5.5", "Anthropic: Claude Haiku 5.5", 1, 5),
  rec("deepseek/deepseek-v4.1-flash", "DeepSeek: DeepSeek V4.1 Flash", 0.1, 0.4),
  rec("openai/gpt-6-luna", "OpenAI: GPT-6 Luna", 2, 8),
  rec("old/retired-cheap", "Old: Retired Cheap", 0.01, 0.01, { expires: "2026-01-01" }),
  rec("tiny/small-context", "Tiny: Small Context", 0.01, 0.01, { context: 8_000 }),
  rec("deepseek/deepseek-v4.1-flash:free", "DeepSeek: V4.1 Flash (free)", 0, 0),
  rec("anthropic/claude-opus-5.5-batch", "Anthropic: Claude Opus 5.5 (batch)", 1.5, 7.5),
  rec("google/gemini-4-preview", "Google: Gemini 4 Preview", 0.2, 0.8),
  rec("deepseek/deepseek-v4.1-flash-20261017", "DeepSeek: DeepSeek V4.1 Flash 1017", 0.08, 0.3),
  rec("anthropic/claude-opus-5.5-0101", "Anthropic: Claude Opus 5.5 0101", 5, 25),
];

describe("CSV parsing and column detection", () => {
  it("parses quotes, CRLF, BOM and semicolons", () => {
    const t = parseCsv('\uFEFFDate;Model;"Cost, USD"\r\n2026-12-01;"a/b ""x""";"1,5"\r\n\r\n');
    expect(t.headers).toEqual(["Date", "Model", "Cost, USD"]);
    expect(t.rows).toEqual([["2026-12-01", 'a/b "x"', "1,5"]]);
  });

  it("detects roles from common headers", () => {
    expect(
      detectColumns([
        "Date",
        "Model",
        "Prompt Tokens",
        "Completion Tokens",
        "Total Tokens",
        "Requests",
        "Spend ($)",
      ]),
    ).toEqual({
      date: 0,
      model: 1,
      promptTokens: 2,
      completionTokens: 3,
      tokens: 4,
      requests: 5,
      cost: 6,
    });
    expect(
      detectColumns(["created_at", "model_id", "usage", "input_tokens", "output_tokens"]),
    ).toEqual({
      date: 0,
      model: 1,
      cost: 2,
      promptTokens: 3,
      completionTokens: 4,
    });
  });

  it("reads numbers and dates in several spellings", () => {
    expect(parseNumber("$1,234.50")).toBe(1234.5);
    expect(parseNumber("USD 3")).toBe(3);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseDay("2026-12-01T10:00:00Z")).toBe("2026-12-01");
    expect(parseDay("12/1/2026")).toBe("2026-12-01");
    expect(parseDay("1796083200")).toBe("2026-12-01");
    expect(parseDay("nope")).toBeNull();
  });

  it("builds records from long and wide layouts", () => {
    const long = parseCsv(
      "date,model,cost,prompt_tokens,completion_tokens\n2026-12-01,a/x,2,100,50\n,,,,\n",
    );
    expect(toRecords(long, detectColumns(long.headers))).toMatchObject([
      {
        date: "2026-12-01",
        model: "a/x",
        cost: 2,
        tokens: 150,
        promptTokens: 100,
        completionTokens: 50,
        requests: null,
      },
    ]);
    const wide = parseCsv(
      "Date,Claude Opus 5.5,GPT-6 Luna,Total\n2026-12-01,$4.00,$1.00,$5.00\n2026-12-02,3,0,3\n",
    );
    const map = detectColumns(wide.headers);
    expect(looksWide(wide, map)).toBe(true);
    expect(guessWideMetric(wide)).toBe("cost");
    const rows = wideToRecords(wide, map.date ?? 0, "cost");
    expect(rows.map((r) => [r.date, r.model, r.cost])).toEqual([
      ["2026-12-01", "Claude Opus 5.5", 4],
      ["2026-12-01", "GPT-6 Luna", 1],
      ["2026-12-02", "Claude Opus 5.5", 3],
    ]);
  });
});

describe("model matching", () => {
  it("matches ids, dated slugs, display names and bare names", () => {
    expect(matchModel("anthropic/claude-opus-5.5", CATALOGUE)?.id).toBe(
      "anthropic/claude-opus-5.5",
    );
    expect(matchModel("anthropic/claude-opus-5.5-20260921", CATALOGUE)?.id).toBe(
      "anthropic/claude-opus-5.5",
    );
    expect(matchModel("Anthropic: Claude Opus 5.5", CATALOGUE)?.id).toBe(
      "anthropic/claude-opus-5.5",
    );
    expect(matchModel("Claude Opus 5.5", CATALOGUE)?.id).toBe("anthropic/claude-opus-5.5");
    expect(matchModel("claude-opus-5.5", CATALOGUE)?.id).toBe("anthropic/claude-opus-5.5");
    expect(matchModel("totally-unknown", CATALOGUE)).toBeNull();
  });
});

const records = [
  {
    date: "2026-12-01",
    model: "anthropic/claude-opus-5.5",
    cost: 80,
    tokens: 2_000_000,
    promptTokens: 1_800_000,
    completionTokens: 200_000,
    requests: 100,
  },
  {
    date: "2026-12-10",
    model: "anthropic/claude-opus-5.5",
    cost: 70,
    tokens: 1_800_000,
    promptTokens: 1_600_000,
    completionTokens: 200_000,
    requests: 90,
  },
  {
    date: "2026-12-10",
    model: "Some Unknown Model",
    cost: 5,
    tokens: 100_000,
    promptTokens: 90_000,
    completionTokens: 10_000,
    requests: 5,
  },
];

describe("summary, savings and tips", () => {
  const s = summarize(records, CATALOGUE);

  it("totals by model and day, with span and monthly rate", () => {
    expect(s.cost).toBe(155);
    expect(s.models[0]?.name).toBe("Claude Opus 5.5");
    expect(s.models[0]?.companyId).toBe("anthropic");
    expect(s.models[1]?.match).toBeNull();
    expect(s.spanDays).toBe(10);
    expect(s.monthlyRate).toBeCloseTo(465);
    expect(s.days.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-10"]);
    expect(s.models[0]?.effectivePrice).toBeCloseTo(150 / 3_800_000);
  });

  it("suggests cheaper, current, large-context models, same company first", () => {
    const out = suggestSavings(s, CATALOGUE, { promptShare: 0.8, today: "2026-12-07" });
    expect(out).toHaveLength(1);
    const alts = out[0]?.alternatives.map((a) => a.model.id) ?? [];
    expect(alts[0]).toBe("anthropic/claude-sonnet-5.5");
    expect(alts).not.toContain("old/retired-cheap");
    expect(alts).not.toContain("tiny/small-context");
    expect(alts).not.toContain("deepseek/deepseek-v4.1-flash:free");
    expect(alts).not.toContain("anthropic/claude-opus-5.5-batch");
    expect(alts).not.toContain("google/gemini-4-preview");
    expect(out[0]?.alternatives[0]?.monthlySaving).toBeGreaterThan(0);
    // An older snapshot of the same model is never offered, and snapshots collapse to one entry.
    expect(alts).not.toContain("anthropic/claude-opus-5.5-0101");
    const names = out[0]?.alternatives.map((a) => a.name.replace(/ \d{4}$/, "")) ?? [];
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps only proven models when a proven set is given", () => {
    const out = suggestSavings(s, CATALOGUE, {
      promptShare: 0.8,
      today: "2026-12-07",
      proven: new Set(["deepseek/deepseek-v4.1-flash"]),
    });
    expect(out[0]?.alternatives.map((a) => a.model.id)).toEqual(["deepseek/deepseek-v4.1-flash"]);
  });

  it("fires tips only for the patterns in the data", () => {
    const ids = usageTips(s).map((t) => t.id);
    expect(ids).toContain("concentration");
    expect(ids).toContain("caching");
    expect(ids).not.toContain("output");
    expect(ids).toContain("batch");
  });
});
