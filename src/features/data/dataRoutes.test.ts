import { describe, expect, it } from "vitest";

import { PAGE_ROUTES } from "@/lib/config/routes";

import { DATA_ROUTES, STATIC_ROUTES, isDataRoute } from "./dataRoutes";

describe("data routes (S13)", () => {
  it("classifies every page route as data or static, never both", () => {
    const all = ["/", ...PAGE_ROUTES].sort();
    expect([...DATA_ROUTES, ...STATIC_ROUTES].sort()).toEqual(all);
    for (const r of DATA_ROUTES) expect(STATIC_ROUTES as readonly string[]).not.toContain(r);
  });

  it("keeps legal, support, settings and methodology pages free of data requests", () => {
    for (const r of ["/privacy", "/terms", "/support", "/settings", "/methodology", "/404"])
      expect(isDataRoute(r)).toBe(false);
  });

  it("recognises data routes with a trailing slash or .html", () => {
    expect(isDataRoute("/")).toBe(true);
    expect(isDataRoute("/lifecycle/")).toBe(true);
    expect(isDataRoute("/insights.html")).toBe(true);
    expect(isDataRoute("/index.html")).toBe(true);
    expect(isDataRoute(null)).toBe(false);
  });
});
