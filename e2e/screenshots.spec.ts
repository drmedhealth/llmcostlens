import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

/** Optional: SCREENSHOT_DIR=<folder> npm run test:e2e -- screenshots */
const DIR = process.env.SCREENSHOT_DIR;
const ROUTES = [
  "/",
  "/models",
  "/companies",
  "/cost",
  "/terrain",
  "/disclosures",
  "/methodology",
  "/analyst",
  "/settings",
  "/support",
];

test.describe("screenshots", () => {
  test.skip(!DIR, "set SCREENSHOT_DIR to capture screenshots");
  for (const theme of ["light", "dark"] as const) {
    for (const route of ROUTES) {
      test(`${theme} ${route}`, async ({ page }) => {
        test.setTimeout(60_000);
        await mockNetwork(page);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        // Scroll through so in-view reveals run before the full-page capture.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 500) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(2000);
        mkdirSync(DIR ?? ".", { recursive: true });
        const name = route === "/" ? "overview" : route.slice(1);
        await page.screenshot({ path: join(DIR ?? ".", `${name}-${theme}.png`), fullPage: true });
      });
    }
  }
});
