import { expect, test } from "@playwright/test";

import { NAV, PAGE_ROUTES } from "../src/lib/config/routes";

import { mockNetwork } from "./fixtures/openrouter";

const WIDTHS = [320, 390, 768, 1024, 1280, 1366, 1440, 1536, 1920];
const ROUTES = ["/", "/models", "/lifecycle", "/sources", "/privacy", "/disclosures"];

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

test.describe("header and page width", () => {
  test.describe.configure({ timeout: 90_000 });
  for (const route of ROUTES) {
    test(`${route} never scrolls sideways; Support and Star are always visible`, async ({
      page,
    }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        await page.waitForTimeout(250);
        const { scrollWidth, innerWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(scrollWidth, `${route} at ${width}px`).toBeLessThanOrEqual(innerWidth);
        for (const id of ["header-support", "header-star"]) {
          const el = page.getByTestId(id);
          await expect(el, `${id} at ${width}px`).toBeVisible();
          await expect(el, `${id} at ${width}px`).toBeInViewport({ ratio: 1 });
          const box = await el.boundingBox();
          expect(box?.width ?? 0).toBeGreaterThanOrEqual(24);
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);
        }
        await expect(page.getByTestId("theme-toggle")).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole("link", { name: "Settings" })).toBeInViewport({ ratio: 1 });
      }
    });
  }
});

// Every page (not just the sample above) at phone widths: long citations, licence notices and
// wide tables have each pushed a single page past 320px before.
test("every route fits 320px and 390px without sideways scroll", async ({ page }) => {
  test.setTimeout(120_000);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["/", ...PAGE_ROUTES]) {
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForTimeout(250);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `${route} at ${width}px`).toBeLessThanOrEqual(width);
    }
  }
});

// The leaderboard's own scroll box must not hide the 30-day sparklines on common phone widths.
test("overview leaderboard fits phone widths without sideways scroll", async ({ page }) => {
  test.setTimeout(90_000);
  for (const width of [320, 360, 375, 390, 412, 430, 640, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const box = page.getByTestId("leaderboard");
    await expect(box.getByRole("row")).toHaveCount(16);
    const { scrollWidth, clientWidth } = await box.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(scrollWidth, `leaderboard at ${width}px`).toBeLessThanOrEqual(clientWidth);
  }
});

test("desktop More menu: keyboard, Escape returns focus, outside click closes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const header = page.locator("header");
  const more = page.getByTestId("nav-more");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  const secondary = NAV.filter((n) => !n.primary);
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  for (const item of secondary)
    await expect(header.getByRole("link", { name: item.label, exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    header.getByRole("link", { name: secondary[0]?.label ?? "", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    header.getByRole("link", { name: secondary[1]?.label ?? "", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(more).toBeFocused();
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await header.getByRole("link", { name: "Lifecycle", exact: true }).click();
  await expect(page).toHaveURL(/\/lifecycle(\?|$)/);
  await expect(more).toHaveAttribute("aria-expanded", "false");
});

test("mobile menu sheet lists every page and Escape returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.getByTestId("menu-toggle");
  await toggle.click();
  const sheet = page.locator("#mobile-nav");
  for (const item of NAV)
    await expect(sheet.getByRole("link", { name: item.label, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(toggle).toBeFocused();
});
