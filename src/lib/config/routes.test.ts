import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { NAV, PAGE_ROUTES } from "./routes";

const render = readFileSync(join(process.cwd(), "render.yaml"), "utf8");

describe("routes", () => {
  it("render.yaml rewrites every page route to its .html file", () => {
    for (const route of PAGE_ROUTES) {
      expect(render).toContain(`source: ${route}\n        destination: ${route}.html`);
    }
  });
  it("render.yaml deploys llmcostlens with both domains and the full connect-src", () => {
    expect(render).toContain("name: llmcostlens");
    expect(render).toContain("- llmcostlens.com");
    expect(render).toContain("- www.llmcostlens.com");
    expect(render).toContain("value: https://llmcostlens.com");
    expect(render).toContain(
      "connect-src 'self' https://openrouter.ai https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com http://localhost:11434 http://127.0.0.1:11434;",
    );
  });
  it("includes the analytics routes in the nav and the sitemap list", () => {
    for (const route of ["/compare", "/lifecycle", "/insights", "/sources"]) {
      expect(PAGE_ROUTES as readonly string[]).toContain(route);
      expect(NAV.some((item) => item.href === route)).toBe(true);
    }
  });
  it("every page route has a page file", () => {
    for (const route of PAGE_ROUTES)
      expect(existsSync(join(process.cwd(), "src/app", route.slice(1), "page.tsx"))).toBe(true);
  });
  it("the Vercel data is in connect-src only as 'self' (fetched at build time, no CORS)", () => {
    expect(render).not.toContain("https://vercel.com");
  });
  it("every nav link is a known route", () => {
    for (const item of NAV)
      expect(item.href === "/" || (PAGE_ROUTES as readonly string[]).includes(item.href)).toBe(
        true,
      );
  });
});
