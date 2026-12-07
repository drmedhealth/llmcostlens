import { expect, test } from "@playwright/test";

import { MOCK_NARRATION } from "./fixtures/anthropic";
import { mockNetwork } from "./fixtures/openrouter";

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

test("overview shows the sample banner, KPIs, share chart and citation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("tokens");
  await expect(page.getByTestId("sample-banner")).toContainText("Sample data, not real usage");
  await expect(page.getByTestId("kpi-strip")).toBeVisible();
  await expect(page.getByTestId("share-chart")).toBeVisible();
  await expect(page.getByTestId("leaderboard").getByRole("row")).toHaveCount(16);
  await expect(page.getByTestId("citation").first()).toContainText("SAMPLE DATA");
  await expect(page.getByRole("link", { name: /Support/ }).first()).toBeVisible();
  await expect(page.getByText("Developed by")).toContainText("Dr. Nilesh Panchal");
});

test("view as table swaps the chart for an accessible table", async ({ page }) => {
  await page.goto("/");
  const panel = page.getByTestId("share-chart");
  await panel.getByRole("button", { name: "View as table" }).click();
  await expect(panel.getByRole("table")).toBeVisible();
  await expect(panel.getByRole("columnheader", { name: "Anthropic" })).toBeVisible();
  await panel.getByRole("button", { name: "View as chart" }).click();
  await expect(panel.getByRole("table")).toHaveCount(0);
});

test("models page lists models and opens a model detail with a labelled extrapolation", async ({
  page,
}) => {
  await page.goto("/models");
  await expect(page.getByTestId("bump-chart")).toBeVisible();
  await expect(page.getByTestId("bar-race")).toBeVisible();
  const table = page.getByTestId("models-table");
  await table.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/models\?m=/);
  await expect(page.getByTestId("model-detail")).toBeVisible();
  await expect(page.getByTestId("model-chart")).toContainText("not a prediction");
});

test("companies page shows treemap, small multiples, HHI and a company detail", async ({
  page,
}) => {
  await page.goto("/companies");
  await expect(page.getByTestId("treemap")).toBeVisible();
  await expect(page.getByTestId("small-multiples")).toBeVisible();
  await expect(page.getByTestId("hhi-chart")).toContainText("HHI");
  await page.goto("/companies?c=anthropic");
  await expect(page.getByTestId("company-detail")).toContainText("Anthropic");
  await expect(page.getByTestId("family-chart")).toBeVisible();
});

test("cost page estimates spend and reacts to the prompt-share slider", async ({ page }) => {
  await page.goto("/cost");
  await expect(page.getByTestId("cost-scatter")).toBeVisible();
  const spend = page.getByTestId("spend-chart");
  await expect(spend).toContainText("p = 80%");
  await page.getByTestId("prompt-share").getByRole("slider").fill("0.5");
  await expect(spend).toContainText("p = 50%");
  await expect(spend).toContainText("Estimated at list price");
});

test("cost page degrades gracefully when the live price lookup fails", async ({ page }) => {
  await page.unrouteAll();
  await mockNetwork(page, { modelsFail: true });
  await page.goto("/cost");
  await expect(page.getByText("Pricing unavailable")).toBeVisible();
  await expect(page.getByTestId("pricing-retry")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("kpi-strip")).toContainText("pricing unavailable");
  await expect(page.getByTestId("leaderboard")).toBeVisible();
});

test("terrain page offers the heatmap alternative and a time scrubber", async ({ page }) => {
  await page.goto("/terrain");
  await expect(page.getByTestId("time-scrubber")).toBeVisible();
  await page.getByRole("radio", { name: "Heatmap" }).click();
  await expect(page.getByTestId("terrain-heatmap")).toBeVisible();
});

test("reduced motion shows the 2D skyline and the heatmap", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("skyline-2d")).toBeVisible();
  await page.goto("/terrain");
  await expect(page.getByTestId("terrain-heatmap")).toBeVisible();
});

test("disclosures show only verified entries with scope labels", async ({ page }) => {
  await page.goto("/disclosures");
  const entries = page.getByTestId("disclosure");
  await expect(entries.first()).toBeVisible();
  await expect(entries.first()).toContainText(
    /Scope not stated|All surfaces|API only|Single gateway|Consumer app/,
  );
});

test("saving an OpenRouter key turns on live mode, removing it goes back to the snapshot", async ({
  page,
}) => {
  await page.goto("/settings");
  await expect(page.getByTestId("live-status")).toHaveText("off");
  await page.getByLabel("OpenRouter API key", { exact: true }).fill("sk-or-e2e-not-a-real-key");
  await page.getByRole("button", { name: "Save OpenRouter key" }).click();
  await expect(page.getByTestId("live-badge").first()).toContainText("LIVE");
  await expect(page.getByTestId("requests-today")).toContainText("1 / 400");
  await page.goto("/");
  await expect(page.getByTestId("live-badge").first()).toBeVisible();
  await expect(page.getByTestId("sample-banner")).toHaveCount(0);
  await expect(page.getByTestId("citation").first()).toContainText("Licensed under CC BY 4.0");
  await page.goto("/settings");
  await page.getByRole("button", { name: "Remove OpenRouter key" }).click();
  await expect(page.getByTestId("live-badge")).toHaveCount(0);
  await expect(page.getByTestId("live-status")).toHaveText("off");
});

test("analyst shows the empty state, then streams a narration with a key", async ({ page }) => {
  await page.goto("/analyst");
  await expect(page.getByTestId("analyst-empty")).toContainText("Add a key in Settings");
  await expect(page.getByTestId("analyst-summary")).toContainText("SAMPLE");
  await page.goto("/settings");
  await page.getByLabel(/Anthropic API key/).fill("sk-ant-e2e-not-a-real-key");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("saved, encrypted")).toBeVisible();
  await page.goto("/analyst");
  await page.getByRole("button", { name: "Summarise this window in three bullet points." }).click();
  await expect(page.getByTestId("analyst-answer")).toContainText(
    MOCK_NARRATION.split("\n")[0] ?? "",
  );
});

test("support page keeps the official addresses", async ({ page }) => {
  await page.goto("/support");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("LLMCostLens");
  await expect(page.getByText("bc1q9zzd3725w54uxh6wuty4cw2ua0myk8m42hr86t")).toBeVisible();
  await expect(page.getByText("0xDaE66ac4dB7FF14EE7ceEEBaAa6d5a916fB30E0d")).toBeVisible();
});

test("dark mode toggles and persists", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("theme-toggle").first().click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.goto("/models");
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("unknown routes render the 404 page", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("No signal");
});
