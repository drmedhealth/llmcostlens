import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

const MODES = ["terrain", "surface", "galaxy"] as const;
/** The only external host the app may call: OpenRouter's data API (mocked here, CSP-listed). */
const ALLOWED_EXTERNAL = /^https:\/\/openrouter\.ai\/api\/v1\//;

/** Every request that leaves localhost, whether or not a route mock answered it. */
function recordExternal(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/^https?:\/\//.test(url) && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url))
      seen.push(url);
  });
  return seen;
}

/** Scenes only render while on screen (offscreen = paused), so bring them into view first. */
async function ready(page: Page, testId: string) {
  const scene = page.getByTestId(testId);
  await scene.scrollIntoViewIfNeeded();
  await expect(scene).toHaveAttribute("data-scene-state", "ready", { timeout: 30_000 });
}

test.describe("3D explorer", () => {
  // Software WebGL under parallel workers is slow; scenes still settle in real time.
  test.describe.configure({ timeout: 60_000 });
  test.beforeEach(async ({ page }) => {
    await mockNetwork(page);
  });

  for (const mode of MODES) {
    test(`/terrain?mode=${mode} renders its 3D scene, legend and controls`, async ({ page }) => {
      const external = recordExternal(page);
      await page.goto(`/terrain?mode=${mode}`);
      const scene = page.getByTestId("terrain-3d");
      await expect(scene).toHaveAttribute("data-mode", mode);
      await expect(scene).toHaveAttribute("role", "application");
      await expect(scene).toHaveAttribute("aria-label", /Arrow keys orbit/);
      await expect(scene.locator("canvas")).toBeVisible();
      await ready(page, "terrain-3d");
      await expect(page.getByRole("tab", { selected: true })).toHaveText(new RegExp(mode, "i"));
      await expect(page.getByTestId("legend")).toBeVisible();
      await page.getByTestId("help-toggle").click();
      await expect(page.getByTestId("scene-help")).toContainText("Camera presets");
      // Labels are DOM (drei <Html>), never a troika font from a CDN.
      if (mode !== "galaxy") await expect(scene.getByText("tokens/day (log)")).toBeVisible();
      expect(external.filter((u) => !ALLOWED_EXTERNAL.test(u))).toEqual([]);
    });
  }

  test("galaxy labels every star, including the centre star at the origin", async ({ page }) => {
    await page.goto("/terrain?mode=galaxy");
    await ready(page, "terrain-3d");
    const scene = page.getByTestId("terrain-3d");
    const stars = Number(await scene.getAttribute("data-stars"));
    expect(stars).toBeGreaterThan(1);
    // Re-check after the scene has run a while: a label must not vanish once mounted.
    for (const wait of [500, 2500]) {
      await page.waitForTimeout(wait);
      await expect(scene.getByTestId("star-label")).toHaveCount(stars);
    }
    await expect(scene.getByTestId("star-label").first()).toBeVisible();
  });

  test("mode tabs update ?mode= and keep one canvas", async ({ page }) => {
    await page.goto("/terrain");
    await expect(page.getByTestId("terrain-3d")).toHaveAttribute("data-mode", "terrain");
    await page.getByTestId("mode-galaxy").click();
    await expect(page).toHaveURL(/mode=galaxy/);
    await expect(page.getByTestId("terrain-3d")).toHaveAttribute("data-mode", "galaxy");
    await page.getByTestId("mode-galaxy").press("ArrowLeft");
    await expect(page).toHaveURL(/mode=surface/);
    await expect(page.getByTestId("terrain-3d").locator("canvas")).toHaveCount(1);
  });

  test("galaxy: keyboard focuses a planet, opens its readout, Esc resets", async ({ page }) => {
    await page.goto("/terrain?mode=galaxy");
    await ready(page, "terrain-3d");
    const app = page.getByTestId("terrain-3d");
    await app.focus();
    await app.press("]");
    const readout = page.getByTestId("planet-readout");
    await expect(readout).toBeVisible();
    await expect(readout.getByRole("link", { name: "Open model" })).toHaveAttribute(
      "href",
      /\/models\?m=/,
    );
    await app.press("Escape");
    await expect(readout).toHaveCount(0);
  });

  test("launch-events tour captions each stop in a live region", async ({ page }) => {
    await page.goto("/terrain?mode=terrain");
    await ready(page, "terrain-3d");
    await page.getByTestId("tour-start").click();
    const caption = page.getByTestId("tour-caption");
    await expect(caption).toHaveAttribute("aria-live", "polite");
    await expect(caption).not.toBeEmpty();
    const first = await caption.textContent();
    await page.getByTestId("tour-next").click();
    await expect(caption).not.toHaveText(first ?? "");
    await expect(page.getByRole("button", { name: "Pause the tour" })).toBeVisible();
  });

  test("hero skyline settles, and falls back to 2D when the WebGL context is lost", async ({
    page,
  }) => {
    await page.goto("/");
    await ready(page, "token-skyline");
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        '[data-testid="token-skyline"] canvas',
      );
      const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await expect(page.getByTestId("skyline-2d")).toBeVisible();
    await expect(page.getByTestId("token-skyline")).toHaveAttribute("data-scene-state", "2d");
  });

  test("the 3D quality setting 'off' shows the 2D views", async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "llmcostlens.settings.v1",
        JSON.stringify({
          state: { activeProvider: "anthropic", providers: {}, sceneQuality: "off" },
          version: 1,
        }),
      ),
    );
    await page.goto("/");
    await expect(page.getByTestId("skyline-2d")).toBeVisible();
    await page.goto("/terrain?mode=galaxy");
    await expect(page.getByTestId("galaxy-2d")).toBeVisible();
  });

  test("no request leaves for an external host on the hero and every mode", async ({ page }) => {
    const external = recordExternal(page);
    await page.goto("/");
    await ready(page, "token-skyline");
    for (const mode of MODES) {
      await page.goto(`/terrain?mode=${mode}`);
      await ready(page, "terrain-3d");
    }
    const unexpected = external.filter((u) => !ALLOWED_EXTERNAL.test(u));
    expect(unexpected).toEqual([]);
    expect(external.some((u) => /font|woff|troika|jsdelivr|unpkg|githack|gstatic/i.test(u))).toBe(
      false,
    );
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test.beforeEach(async ({ page }) => {
    await mockNetwork(page);
  });

  test("every 3D view has its 2D fallback and the tour steps by hand", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("skyline-2d")).toBeVisible();
    await expect(page.getByTestId("token-skyline").locator("canvas")).toHaveCount(0);
    await expect(page.getByTestId("ticker-toggle")).toBeHidden();
    await page.goto("/terrain?mode=terrain");
    await expect(page.getByTestId("terrain-heatmap")).toBeVisible();
    await page.getByTestId("tour-start").click();
    await expect(page.getByTestId("tour-caption")).not.toBeEmpty();
    // No autoplay under reduced motion: no play/pause control, only previous/next.
    await expect(page.getByRole("button", { name: /Pause the tour|Play the tour/ })).toHaveCount(0);
    await page.goto("/terrain?mode=surface");
    await expect(page.getByTestId("terrain-heatmap")).toBeVisible();
    await page.goto("/terrain?mode=galaxy");
    await expect(page.getByTestId("galaxy-2d")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
  });
});

test.describe("motion polish", () => {
  test.beforeEach(async ({ page }) => {
    await mockNetwork(page);
  });

  test("ticker pauses from its button (WCAG 2.2.2)", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByTestId("ticker-toggle");
    await toggle.scrollIntoViewIfNeeded();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("ticker")).toHaveAttribute("data-paused", "true");
    const state = await page
      .locator(".ticker-tape")
      .evaluate((el) => getComputedStyle(el).animationPlayState);
    expect(state).toBe("paused");
  });

  test("KPI count-ups end on the formatted value with tabular digits", async ({ page }) => {
    await page.goto("/");
    const strip = page.getByTestId("kpi-strip");
    const first = strip.getByTestId("count-up").first();
    await expect(first).toHaveCSS("font-variant-numeric", "tabular-nums");
    const final = (await strip.locator(".sr-only").first().textContent()) ?? "";
    await expect(first).toHaveText(final);
  });
});

/** Optional: SCREENSHOT_3D_DIR=<folder> npm run test:e2e -- three */
const DIR = process.env.SCREENSHOT_3D_DIR;
test.describe("3D screenshots", () => {
  test.skip(!DIR, "set SCREENSHOT_3D_DIR to capture the 3D screenshots");
  for (const theme of ["light", "dark"] as const) {
    test(`${theme} hero`, async ({ page }) => {
      test.setTimeout(90_000);
      await mockNetwork(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.goto("/");
      await ready(page, "token-skyline");
      await page.waitForTimeout(500);
      mkdirSync(DIR ?? ".", { recursive: true });
      await page
        .locator("section")
        .first()
        .screenshot({ path: join(DIR ?? ".", `hero-${theme}.png`) });
    });
    for (const mode of MODES) {
      test(`${theme} ${mode}`, async ({ page }) => {
        test.setTimeout(90_000);
        await mockNetwork(page);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto(`/terrain?mode=${mode}`);
        await ready(page, "terrain-3d");
        await page.waitForTimeout(800);
        mkdirSync(DIR ?? ".", { recursive: true });
        await page
          .getByTestId("terrain")
          .screenshot({ path: join(DIR ?? ".", `terrain-${mode}-${theme}.png`) });
      });
    }
  }
});
