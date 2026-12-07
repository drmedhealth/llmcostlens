import { describe, expect, it } from "vitest";

import { parseTasks } from "./tasks.mjs";

const body = {
  data: {
    window_days: 7,
    as_of: "2026-12-06",
    classifications: [
      {
        tag: "data:extract",
        display_name: "Extraction",
        macro_category: "data",
        usage_share: 0.2,
        token_share: 0.1,
        category_usage_share: 0.5,
        category_token_share: 0.4,
        models: [{ id: "google/gemini-x", tag_usage_share: 0.3, tag_token_share: 0.2, extra: 1 }],
      },
      {
        tag: "code:general_impl",
        display_name: "Code Generation",
        macro_category: "code",
        usage_share: 0.3,
        token_share: 0.5,
        models: [
          { id: "b/two", tag_usage_share: 0.1, tag_token_share: 0.1 },
          { id: "a/one", tag_usage_share: 0.5, tag_token_share: 0.6 },
        ],
        unknown_field: "kept out",
      },
    ],
    macro_categories: [
      { key: "data", label: "Data", usage_share: 0.4, token_share: 0.3 },
      { key: "code", label: "Code", usage_share: 0.6, token_share: 0.7 },
    ],
  },
};

describe("parseTasks", () => {
  it("keeps documented fields, sorts by token share and records metadata", () => {
    const out = parseTasks(body);
    expect(out.meta).toEqual({
      as_of: "2026-12-06",
      window_days: 7,
      source: "openrouter-classifications",
    });
    expect(out.classifications.map((c) => c.tag)).toEqual(["code:general_impl", "data:extract"]);
    expect(out.classifications[0]?.models.map((m) => m.id)).toEqual(["a/one", "b/two"]);
    expect(out.classifications[0]).not.toHaveProperty("unknown_field");
    expect(out.classifications[1]?.models[0]).not.toHaveProperty("extra");
    expect(out.macro_categories.map((m) => m.key)).toEqual(["code", "data"]);
  });

  it("rejects a changed shape", () => {
    expect(() => parseTasks({ data: { as_of: "x", classifications: [] } })).toThrow();
    expect(() =>
      parseTasks({ data: { ...body.data, classifications: [{ tag: "x", token_share: 2 }] } }),
    ).toThrow();
  });
});
