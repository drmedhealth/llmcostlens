import { describe, expect, it } from "vitest";

import type { ModelRecord } from "@/lib/data/schemas";

import { summarize } from "./analyze";
import { detectColumns, parseCsv, toRecords, type UsageRecord } from "./csv";
import { findAnomalies, forecast } from "./forecast";
import {
  cacheAnalysis,
  periodChange,
  reconcile,
  requestPercentiles,
  runRate,
  simulate,
  spikeDriver,
  unitEconomics,
} from "./insights";
import { sampleUsageCsv } from "./sample";

const rec = (
  id: string,
  name: string,
  p: number,
  c: number,
  extra: Partial<ModelRecord> = {},
): ModelRecord => ({
  id,
  slug: id,
  name,
  created: null,
  context: 200_000,
  prompt: p / 1e6,
  completion: c / 1e6,
  tokenizer: null,
  open: null,
  ...extra,
});

const CATALOGUE = [
  rec("anthropic/claude-sonnet-5.5", "Anthropic: Claude Sonnet 5.5", 3, 15, {
    cacheRead: 0.3e-6,
    cacheWrite: 3.75e-6,
  }),
  rec("anthropic/claude-haiku-5.5", "Anthropic: Claude Haiku 5.5", 1, 5),
  rec("x-ai/grok-4.5", "xAI: Grok 4.5", 1, 5),
  rec("openai/gpt-oss-120b", "OpenAI: gpt-oss-120b", 0.05, 0.2),
  rec("deepseek/deepseek-v4-flash", "DeepSeek: DeepSeek V4 Flash", 0.2, 0.8),
];

const sampleRecords = (): UsageRecord[] => {
  const t = parseCsv(sampleUsageCsv());
  return toRecords(t, detectColumns(t.headers));
};

describe("the sample file exercises every analysis", () => {
  const records = sampleRecords();
  const s = summarize(records, CATALOGUE);

  it("detects every column, keys and providers", () => {
    const t = parseCsv(sampleUsageCsv());
    expect(Object.keys(detectColumns(t.headers)).sort()).toEqual(
      [
        "cachedTokens",
        "completionTokens",
        "cost",
        "date",
        "group",
        "model",
        "promptTokens",
        "provider",
        "requests",
      ].sort(),
    );
    expect(s.spanDays).toBe(45);
    expect(s.groups.map((g) => g.name).sort()).toEqual([
      "batch-jobs",
      "research-agent",
      "support-bot",
    ]);
    expect(s.providers).toHaveLength(5);
    expect(s.hasCache).toBe(true);
  });

  it("finds the runaway-agent spike", () => {
    const daily = s.days.map((d) => ({ date: d.date, value: d.cost }));
    expect(findAnomalies(daily).map((a) => a.date)).toEqual(["2026-11-27"]);
    expect(forecast(daily)?.month).toBe("2026-12");
    // The bigger model that day is Sonnet, but the one that jumped is Grok on the agent key.
    expect(spikeDriver(records, "2026-11-27", "cost")?.name).toBe("x-ai/grok-4.5");
    expect(spikeDriver(records, "2026-11-27", "cost", (r) => r.group)?.name).toBe("research-agent");
  });

  it("measures caching, run rate, period change and unit costs", () => {
    const c = cacheAnalysis(s, 0.5);
    const sonnet = c.rows.find((r) => r.usage.raw === "anthropic/claude-sonnet-5.5");
    expect(sonnet?.hitRate).toBeCloseTo(0.2, 2);
    expect(sonnet?.estimated).toBe(false);
    expect(sonnet && sonnet.realized > 0 && sonnet.potential > 0).toBe(true);
    // DeepSeek already caches 50%: nothing more at a 50% target.
    expect(c.rows.find((r) => r.usage.companyId === "deepseek")?.potential).toBeCloseTo(0, 6);

    const rr = runRate(s.days, s);
    expect(rr.last7).toBeGreaterThan(0);
    expect(rr.wow).not.toBeNull();

    const pc = periodChange(records, s);
    expect(pc?.window).toBe(7);
    expect(pc && pc.volume + pc.mix + pc.rate).toBeCloseTo(
      (pc?.current.cost ?? 0) - (pc?.previous.cost ?? 0),
      6,
    );

    const units = unitEconomics(s);
    expect(
      units.find((u) => u.usage.raw === "anthropic/claude-sonnet-5.5")?.costPerRequest,
    ).toBeGreaterThan(0);
    expect(requestPercentiles(records, s)).toBeNull(); // daily rows, not per request
  });

  it("reconciles billed cost to list price within a few percent", () => {
    const rows = reconcile(s);
    const sonnet = rows.find((r) => r.usage.raw === "anthropic/claude-sonnet-5.5");
    expect(Math.abs(sonnet?.variance ?? 1)).toBeLessThan(0.02);
  });
});

describe("simulator and request percentiles", () => {
  const records: UsageRecord[] = [
    {
      date: "2026-12-01",
      model: "anthropic/claude-sonnet-5.5",
      cost: 300,
      tokens: 50e6,
      promptTokens: 40e6,
      completionTokens: 10e6,
      requests: 1000,
    },
    {
      date: "2026-12-30",
      model: "anthropic/claude-sonnet-5.5",
      cost: 300,
      tokens: 50e6,
      promptTokens: 40e6,
      completionTokens: 10e6,
      requests: 1000,
    },
  ];
  const s = summarize(records, CATALOGUE);

  it("adds up levers against the monthly baseline", () => {
    const haiku = CATALOGUE[1];
    if (!haiku) throw new Error("missing");
    const sim = simulate(
      s,
      {
        moves: [{ from: "anthropic/claude-sonnet-5.5", to: haiku, share: 0.5 }],
        cacheHit: 0,
        batchShare: 0.2,
      },
      0.8,
    );
    expect(sim.baseline).toBeCloseTo(600);
    // Half the tokens (50M) at Haiku's blended price ($1.80/M) instead of $300: -210.
    expect(sim.lines[0]?.delta).toBeCloseTo(-210);
    // Batch: 20% of $600 at half price: -60.
    expect(sim.lines[1]?.delta).toBeCloseTo(-60);
    expect(sim.projected).toBeCloseTo(330);
  });

  it("computes percentiles only for per-request files", () => {
    const perRequest: UsageRecord[] = Array.from({ length: 100 }, (_, i) => ({
      date: "2026-12-01",
      model: "a/b",
      cost: (i + 1) / 100,
      tokens: null,
      promptTokens: null,
      completionTokens: null,
      requests: null,
    }));
    const p = requestPercentiles(perRequest, summarize(perRequest, []));
    expect(p?.n).toBe(100);
    expect(p?.p50).toBeCloseTo(0.505);
    expect(p?.max).toBe(1);
  });
});
