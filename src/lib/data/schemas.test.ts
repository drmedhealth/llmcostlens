import { describe, expect, it } from "vitest";

import {
  ModelsResponseSchema,
  RankingsResponseSchema,
  TokenCountSchema,
  toModelRecord,
} from "./schemas";

describe("TokenCountSchema", () => {
  it("parses OpenRouter's string token counts", () => {
    expect(TokenCountSchema.parse("547010009633")).toBe(547010009633);
    expect(TokenCountSchema.parse(12)).toBe(12);
    expect(TokenCountSchema.safeParse("12abc").success).toBe(false);
    expect(TokenCountSchema.safeParse("-5").success).toBe(false);
  });
});

describe("RankingsResponseSchema", () => {
  it("keeps the meta block", () => {
    const parsed = RankingsResponseSchema.parse({
      data: [{ date: "2026-12-01", model_permaslug: "a/b", total_tokens: "10" }],
      meta: { as_of: "2026-12-02T00:00:00Z", extra: 1 },
    });
    expect(parsed.meta.as_of).toBe("2026-12-02T00:00:00Z");
    expect(parsed.data[0]?.total_tokens).toBe(10);
  });

  it("rejects malformed dates", () => {
    expect(
      RankingsResponseSchema.safeParse({
        data: [{ date: "1/12/2026", model_permaslug: "a/b", total_tokens: "1" }],
        meta: { as_of: "x" },
      }).success,
    ).toBe(false);
  });
});

describe("toModelRecord", () => {
  it("compacts an API model", () => {
    const parsed = ModelsResponseSchema.parse({
      data: [
        {
          id: "acme/test",
          canonical_slug: "acme/test-20260101",
          name: "Acme: Test",
          created: 1,
          context_length: 1000,
          pricing: { prompt: "0.000001", completion: "0.000002" },
        },
      ],
    });
    const first = parsed.data[0];
    expect(first).toBeDefined();
    if (!first) return;
    expect(toModelRecord(first)).toMatchObject({
      slug: "acme/test-20260101",
      prompt: 0.000001,
      completion: 0.000002,
    });
  });
});
