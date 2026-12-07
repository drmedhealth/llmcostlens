import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

/** Optional: ANALYTICS_SCREENSHOT_DIR=<folder> npx playwright test analytics-screenshots */
const DIR = process.env.ANALYTICS_SCREENSHOT_DIR;
/** Route -> a panel that exists once the data has loaded. */
const ROUTES: Record<string, string> = {
  "/lifecycle": "lifecycle-timeline",
  "/sources": "sources-vercel",
  "/compare": "compare-verdict",
  "/insights": "cohort-chart",
  "/disclosures": "disclosure-timeline",
  "/models": "models-table",
};

test.describe("analytics screenshots", () => {
  test.skip(!DIR, "set ANALYTICS_SCREENSHOT_DIR to capture screenshots");
  for (const theme of ["light", "dark"] as const) {
    for (const [route, ready] of Object.entries(ROUTES)) {
      test(`${theme} ${route}`, async ({ page }) => {
        test.setTimeout(90_000);
        await mockNetwork(page);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto(route);
        await expect(page.getByTestId(ready)).toBeAttached();
        // Panels reveal on scroll: scroll each one into view before the full-page capture.
        const panels = page.locator("main section");
        const n = await panels.count();
        for (let i = 0; i < n; i++) {
          await panels.nth(i).scrollIntoViewIfNeeded();
          await page.waitForTimeout(80);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        // Grow the viewport to the page height first, then let charts re-measure and finish
        // animating, so the capture never catches a path mid-transition.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: 1440, height });
        await page.waitForTimeout(1500);
        mkdirSync(DIR ?? ".", { recursive: true });
        await page.screenshot({ path: join(DIR ?? ".", `${route.slice(1)}-${theme}.png`) });
      });
    }
  }
});
