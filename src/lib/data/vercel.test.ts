import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  compareSources,
  divergence,
  linearTrend,
  openRouterCompanyShares,
  rankAgreement,
  rollingMean,
  spendVsTokens,
} from "@/lib/analytics/sources";
import { dataset, DATES } from "@/test/fixtures";

import {
  VERCEL_NOTICE,
  companyShares,
  labCompanyId,
  labLabel,
  loadVercel,
  mapVercelModel,
  parseVercelSnapshot,
  vercelCitation,
  type VercelRow,
} from "./vercel";

describe("Vercel lab mapping", () => {
  it.each([
    ["anthropic", "anthropic"],
    ["zai", "z-ai"],
    ["spacexai", "x-ai"],
    ["xai", "x-ai"],
    ["alibaba", "qwen"],
    ["mistral", "mistralai"],
    ["meta", "meta"],
    ["moonshotai", "moonshotai"],
    ["Google", "google"],
  ])("%s -> %s", (lab, id) => {
    expect(labCompanyId(lab)).toBe(id);
  });

  it("auto-labels unknown labs", () => {
    expect(labCompanyId("reflection")).toBe("reflection");
    expect(labLabel("reflection")).toBe("Reflection");
    expect(labLabel("thinkingmachines")).toBe("Thinkingmachines");
    expect(labLabel("zai")).toBe("Zhipu Z.ai");
  });
});

describe("Vercel model-name mapping", () => {
  it.each([
    ["Claude Opus 5.5", "anthropic"],
    ["GPT-6 Luna", "openai"],
    ["GPT 5.4 Mini", "openai"],
    ["Gemini 3 Flash", "google"],
    ["DeepSeek V4.1 Flash 1017", "deepseek"],
    ["GLM 5.3 Flash", "z-ai"],
    ["Kimi K3", "moonshotai"],
    ["MiniMax M2.5", "minimax"],
    ["Nemotron 3.5 Lightning Free", "nvidia"],
    ["Step 3.7 Flash", "stepfun"],
    ["Grok 5", "x-ai"],
  ])("%s -> %s", (name, id) => {
    expect(mapVercelModel(name)).toMatchObject({ companyId: id, mapped: true });
  });

  it("maps Other and auto-labels unknown names", () => {
    expect(mapVercelModel("Other").companyId).toBe("other");
    expect(mapVercelModel("Beam 1.0")).toEqual({
      name: "Beam 1.0",
      companyId: "beam",
      company: "Beam",
      mapped: false,
    });
  });
});

const row = (
  date: string,
  name: string,
  metric: VercelRow["metric"],
  share: number,
): VercelRow => ({
  date,
  name,
  metric,
  share_percent: share,
});

describe("Vercel snapshot parsing", () => {
  it("parses the committed snapshots with their CC BY notice", () => {
    for (const file of ["vercel-labs.json", "vercel-models.json"]) {
      const snap = parseVercelSnapshot(
        JSON.parse(readFileSync(join(process.cwd(), "public/data", file), "utf8")),
      );
      expect(snap.meta.license).toBe("CC-BY-4.0");
      expect(snap.meta.notice).toBe(VERCEL_NOTICE);
      expect(snap.rows.length).toBeGreaterThan(100);
      expect(snap.meta.start_date).toBe("2025-10-01");
    }
  });

  it("rejects a changed shape and loads through fetch", async () => {
    expect(() => parseVercelSnapshot({ meta: {}, rows: [] })).toThrow();
    const body = {
      meta: {
        dataset: "labs",
        license: "CC-BY-4.0",
        license_url: "https://creativecommons.org/licenses/by/4.0/",
        notice: VERCEL_NOTICE,
        start_date: "2026-01-01",
        end_date: "2026-01-01",
      },
      fetched_at: null,
      rows: [row("2026-01-01", "google", "tokens", 100)],
    };
    const ok = await loadVercel("/x", async () => new Response(JSON.stringify(body)));
    expect(ok.rows).toHaveLength(1);
    await expect(loadVercel("/x", async () => new Response("", { status: 404 }))).rejects.toThrow(
      "404",
    );
    expect(vercelCitation(ok.meta)).toContain("2026-01-01 to 2026-01-01");
    expect(vercelCitation(ok.meta)).toContain(VERCEL_NOTICE);
  });

  it("sums labs that map to one company and converts percent to fractions", () => {
    const s = companyShares(
      [
        row("2026-01-01", "xai", "tokens", 10),
        row("2026-01-01", "spacexai", "tokens", 5),
        row("2026-01-02", "google", "tokens", 50),
        row("2026-01-02", "google", "spend", 70),
      ],
      "tokens",
    );
    expect(s.dates).toEqual(["2026-01-01", "2026-01-02"]);
    expect(s.byCompany.get("x-ai")?.[0]).toBeCloseTo(0.15, 12);
    expect(s.byCompany.get("x-ai")?.[1]).toBe(0);
    expect(s.byCompany.get("google")).toEqual([0, 0.5]);
  });
});

describe("OpenRouter vs Vercel", () => {
  const ds = dataset();
  // Fixture shares on day 0 (identified tokens, `other` excluded): Anthropic 1000/1900, OpenAI 900/1900.
  const d0 = DATES[0] ?? "";
  const d1 = DATES[1] ?? "";
  const rows = [
    row(d0, "anthropic", "tokens", 60),
    row(d0, "openai", "tokens", 40),
    row(d1, "anthropic", "tokens", 30),
    row(d1, "openai", "tokens", 50),
    row(d1, "google", "tokens", 20),
    row(d0, "anthropic", "spend", 80),
    row(d0, "openai", "spend", 20),
    row("2020-01-01", "anthropic", "tokens", 100),
  ];

  it("takes OpenRouter shares of identified tokens", () => {
    const or = openRouterCompanyShares(ds);
    expect(or.get("anthropic")?.[0]).toBeCloseTo(1000 / 1900, 12);
    expect(or.has("other")).toBe(false);
  });

  it("aligns on common dates and measures the gap in points", () => {
    const cmp = compareSources(ds, rows);
    expect(cmp.dates).toEqual([d0, d1]);
    expect(cmp.companies[0]?.id).toBe("anthropic");
    expect(divergence(cmp, "anthropic")[0]).toBeCloseTo(0.6 - 1000 / 1900, 12);
  });

  it("Spearman per day over companies present in either source (null under 3)", () => {
    const cmp = compareSources(ds, rows);
    const rho = rankAgreement(cmp);
    expect(rho[0]).toBeNull();
    // Day 1: OpenRouter A > O > G (G = 0), Vercel O > A > G: d = (1, -1, 0), rho = 1 - 6*2/24 = 0.5.
    expect(rho[1]).toBeCloseTo(0.5, 12);
  });

  it("spend share over token share says who earns more per token", () => {
    const e = spendVsTokens(rows, d0, d0);
    const a = e.find((x) => x.id === "anthropic");
    expect(a?.ratio).toBeCloseTo(80 / 60, 12);
    expect(e.find((x) => x.id === "openai")?.ratio).toBeCloseTo(0.5, 12);
  });

  it("linear trend and rolling mean skip gaps", () => {
    expect(linearTrend([1, null, 3, 4])?.slope).toBeCloseTo(1, 12);
    expect(linearTrend([1, null])).toBeNull();
    expect(rollingMean([1, 2, null, 4], 2)).toEqual([null, 1.5, 2, 4]);
  });
});
