import { describe, expect, it } from "vitest";

import { lastDays } from "@/lib/analytics/series";
import { dataset } from "@/test/fixtures";

import { leaderboard, previousWindow, slottedCompanies } from "./derive";

describe("dashboard derivations", () => {
  const ds = dataset();
  it("orders slotted companies by palette slot with Other last", () => {
    expect(slottedCompanies(ds).map((g) => g.key)).toEqual([
      "anthropic",
      "openai",
      "google",
      "other",
    ]);
  });
  it("finds the previous window of equal length", () => {
    expect(previousWindow({ start: 10, end: 19 })).toEqual({ start: 0, end: 9 });
    expect(previousWindow({ start: 0, end: 9 })).toBeNull();
  });
  it("ranks models with deltas and marks new entries", () => {
    const board = leaderboard(ds, lastDays(ds, 10));
    expect(board[0]?.rank).toBe(1);
    expect(board[0]?.companyId).toBe("anthropic");
    const google = board.find((r) => r.companyId === "google");
    expect(google?.delta).toBeNull();
    expect(board.every((r) => r.spark.length === 10)).toBe(true);
  });
});
