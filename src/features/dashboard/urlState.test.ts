import { describe, expect, it } from "vitest";

import { parseViewQuery, withViewQuery } from "./urlState";
import { matchesCompany } from "./viewStore";

describe("URL view state", () => {
  it("parses valid parameters and ignores bad ones", () => {
    expect(parseViewQuery("?w=30&company=anthropic&merge=0&m=a/b,c/d")).toEqual({
      window: "30",
      company: "anthropic",
      merge: false,
      models: ["a/b", "c/d"],
    });
    expect(parseViewQuery("?w=12&company=%3Cscript%3E&merge=yes")).toEqual({});
  });

  it("writes view state after page parameters and keeps other parameters", () => {
    expect(withViewQuery("?c=google", { window: "90", company: "all", merge: true })).toBe(
      "?c=google&w=90&merge=1",
    );
    expect(withViewQuery("?w=7&m=x", { window: "365", company: "openai", merge: false })).toBe(
      "?m=x&w=365&company=openai&merge=0",
    );
  });

  it("sets or clears the model list when the page owns it", () => {
    expect(
      withViewQuery("?m=old", { window: "30", company: "all", merge: true, models: ["a/b", "c"] }),
    ).toBe("?m=a/b,c&w=30&merge=1");
    expect(withViewQuery("?m=old", { window: "30", company: "all", merge: true, models: [] })).toBe(
      "?w=30&merge=1",
    );
  });

  it("round-trips", () => {
    const state = { window: "all" as const, company: "x-ai", merge: false, models: ["p/q"] };
    const q = parseViewQuery(withViewQuery("", state));
    expect(q).toEqual({ window: "all", company: "x-ai", merge: false, models: ["p/q"] });
  });

  it("company filter", () => {
    expect(matchesCompany("all", "google")).toBe(true);
    expect(matchesCompany("google", "google")).toBe(true);
    expect(matchesCompany("openai", "google")).toBe(false);
  });
});
