import { describe, expect, it } from "vitest";

import { contentChanged, parseRankings, rankingsUrl, rankingsWindow } from "./refresh.mjs";

describe("refresh helpers", () => {
  it("keeps meta and sorts rows", () => {
    const out = parseRankings({
      data: [
        { date: "2026-12-02", model_permaslug: "a/b", total_tokens: "5" },
        { date: "2026-12-01", model_permaslug: "a/c", total_tokens: "7" },
      ],
      meta: { as_of: "2026-12-03T00:00:00Z", version: 3 },
    });
    expect(out.meta).toEqual({ as_of: "2026-12-03T00:00:00Z", version: 3 });
    expect(out.data.map((r) => r.date)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(out.data[0].total_tokens).toBe("7");
  });

  it("rejects bad token counts", () => {
    expect(() =>
      parseRankings({
        data: [{ date: "2026-12-01", model_permaslug: "a", total_tokens: "x" }],
        meta: { as_of: "t" },
      }),
    ).toThrow();
  });

  it("uses a 366-day window of complete days, ending yesterday (UTC)", () => {
    const w = rankingsWindow(Date.UTC(2026, 11, 6, 3, 17));
    expect(w).toEqual({ start: "2025-12-05", end: "2026-12-05", today: "2026-12-06" });
    expect(rankingsUrl(w)).toBe(
      "https://openrouter.ai/api/v1/datasets/rankings-daily?start_date=2025-12-05&end_date=2026-12-05",
    );
  });

  it("drops a partial current day if the API returns one", () => {
    const out = parseRankings(
      {
        data: [
          { date: "2026-12-05", model_permaslug: "a/b", total_tokens: "5" },
          { date: "2026-12-06", model_permaslug: "a/b", total_tokens: "1" },
        ],
        meta: { as_of: "t" },
      },
      { before: "2026-12-06" },
    );
    expect(out.data.map((r) => r.date)).toEqual(["2026-12-05"]);
  });

  it("ignores timestamp-only changes", () => {
    const a = { data: [1], meta: { as_of: "x" }, fetched_at: "1" };
    expect(contentChanged(a, { ...a, fetched_at: "2" })).toBe(false);
    expect(contentChanged(a, { ...a, data: [2] })).toBe(true);
    expect(contentChanged(null, a)).toBe(true);
  });
});
