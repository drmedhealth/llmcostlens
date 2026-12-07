import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { PAGE_ROUTES } from "../src/lib/config/routes";

import { mockNetwork } from "./fixtures/openrouter";

const ROUTES = ["/", ...PAGE_ROUTES, "/companies?c=anthropic", "/terrain?mode=galaxy"];

/** Scroll the page so in-view reveals and lazy charts mount before the audit. */
async function settle(page: Page) {
  await expect(page.locator("main")).toBeVisible();
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(600);
}

test.describe("axe WCAG 2.2 AA", () => {
  test.describe.configure({ timeout: 90_000 });
  for (const theme of ["light", "dark"] as const) {
    for (const route of ROUTES) {
      test(`${theme} ${route} has no serious or critical violations`, async ({ page }) => {
        await mockNetwork(page);
        // Reduced motion: entrance animations finish at once, so colours are measured at rest.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto(route);
        await settle(page);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          // WebGL canvases are opaque to axe; their text alternatives are tested in three.spec.
          .exclude("canvas")
          .analyze();
        const bad = results.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(" ")} :: ${n.failureSummary}`),
          }));
        expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
      });
    }
  }
});
