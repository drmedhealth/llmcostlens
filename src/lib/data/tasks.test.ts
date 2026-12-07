import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { companyMonogram } from "./companies";
import { buildTaskView, leaderCounts, loadTasks, parseTasksSnapshot, tasksCitation } from "./tasks";

/** Also validates the committed snapshot: the daily refresh runs this file before committing. */
const raw: unknown = JSON.parse(
  readFileSync(join(process.cwd(), "public/data/tasks.json"), "utf8"),
);

describe("committed tasks snapshot", () => {
  it("parses with the browser's schema", async () => {
    const snap = await loadTasks(async () => new Response(JSON.stringify(raw)));
    expect(snap.classifications.length).toBeGreaterThan(0);
    expect(snap.meta.as_of).toBeTruthy();
    const total = snap.classifications.reduce((a, c) => a + c.token_share, 0);
    expect(total).toBeGreaterThan(0.5);
    expect(total).toBeLessThan(1.01);
  });
});

const snap = parseTasksSnapshot({
  meta: { as_of: "2026-12-06", window_days: 7 },
  macro_categories: [
    { key: "code", label: "Code", usage_share: 0.5, token_share: 0.7 },
    { key: "data", label: "Data", usage_share: 0.5, token_share: 0.3 },
  ],
  classifications: [
    {
      tag: "code:impl",
      display_name: "Code Generation",
      macro_category: "code",
      usage_share: 0.3,
      token_share: 0.5,
      models: [
        { id: "openai/gpt-x", tag_usage_share: 0.6, tag_token_share: 0.2 },
        { id: "anthropic/claude-y", tag_usage_share: 0.2, tag_token_share: 0.7 },
      ],
    },
    {
      tag: "code:debug",
      display_name: "Debugging",
      macro_category: "code",
      usage_share: 0.2,
      token_share: 0.2,
      models: [{ id: "anthropic/claude-y", tag_usage_share: 1, tag_token_share: 1 }],
    },
    {
      tag: "misc:new",
      display_name: "Brand New Task",
      macro_category: "brand_new",
      usage_share: 0.6,
      token_share: 0.3,
      models: [{ id: "openai/gpt-x", tag_usage_share: 1, tag_token_share: 1 }],
    },
  ],
});

describe("buildTaskView", () => {
  it("merges dated releases of one model into a single row", () => {
    const dated = parseTasksSnapshot({
      meta: { as_of: "2026-12-06", window_days: 7 },
      macro_categories: [],
      classifications: [
        {
          tag: "code:impl",
          display_name: "Code Generation",
          macro_category: "code",
          usage_share: 1,
          token_share: 1,
          models: [
            {
              id: "deepseek/deepseek-v4.1-flash-20261017",
              tag_usage_share: 0.3,
              tag_token_share: 0.3,
            },
            {
              id: "deepseek/deepseek-v4.1-flash-20260910",
              tag_usage_share: 0.1,
              tag_token_share: 0.1,
            },
            { id: "openai/gpt-x", tag_usage_share: 0.35, tag_token_share: 0.35 },
          ],
        },
      ],
    });
    const models = buildTaskView(dated, "tokens", new Map())[0]?.tasks[0]?.models ?? [];
    expect(models).toHaveLength(2);
    expect(models[0]?.companyId).toBe("deepseek");
    expect(models[0]?.share).toBeCloseTo(0.4);
  });

  it("groups by macro category and orders models by the chosen metric", () => {
    const view = buildTaskView(snap, "tokens", new Map());
    expect(view.map((g) => g.key)).toEqual(["code", "brand_new"]);
    expect(view[0]?.share).toBeCloseTo(0.7);
    expect(view[0]?.tasks.map((t) => t.name)).toEqual(["Code Generation", "Debugging"]);
    expect(view[0]?.tasks[0]?.models[0]?.companyId).toBe("anthropic");
    const byRequests = buildTaskView(snap, "requests", new Map());
    expect(byRequests[0]?.key).toBe("brand_new");
    expect(byRequests.find((g) => g.key === "code")?.tasks[0]?.models[0]?.companyId).toBe("openai");
  });

  it("labels unknown macro categories from their key", () => {
    const view = buildTaskView(snap, "tokens", new Map());
    expect(view.find((g) => g.key === "brand_new")?.label).toBe("Brand New");
  });

  it("counts which company leads the most tasks", () => {
    expect(leaderCounts(buildTaskView(snap, "tokens", new Map()))).toEqual([
      { companyId: "anthropic", company: "Anthropic", wins: 2 },
      { companyId: "openai", company: "OpenAI", wins: 1 },
    ]);
  });
});

describe("tasksCitation and monograms", () => {
  it("cites OpenRouter with the as-of date, and flags sample data", () => {
    expect(tasksCitation({ as_of: "2026-12-06", window_days: 7 })).toBe(
      "Source: OpenRouter (openrouter.ai/rankings), as of 2026-12-06. Licensed under CC BY 4.0.",
    );
    expect(tasksCitation({ as_of: "x", window_days: 7, sample: true })).toMatch(/^SAMPLE DATA/);
  });

  it("uses known monograms and derives initials for new companies", () => {
    expect(companyMonogram("anthropic")).toBe("A");
    expect(companyMonogram("deepseek")).toBe("DS");
    expect(companyMonogram("motif-technologies")).toBe("MT");
  });
});
