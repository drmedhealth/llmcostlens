import { expect, test, type Page } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

/** Panels fade in on scroll: bring one into view before asserting on it. */
async function reveal(page: Page, testId: string) {
  const panel = page.getByTestId(testId);
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toBeVisible();
  return panel;
}

async function tableRoundTrip(page: Page, testId: string, header: string | RegExp) {
  const panel = await reveal(page, testId);
  await panel.getByRole("button", { name: "View as table" }).click();
  await expect(panel.getByRole("columnheader", { name: header }).first()).toBeVisible();
  await panel.getByRole("button", { name: "View as chart" }).click();
  await expect(panel.getByRole("region", { name: /\(table\)/ })).toHaveCount(0);
}

test("lifecycle shows status counts, feeds, a timeline and a trend with markers", async ({
  page,
}) => {
  await page.goto("/lifecycle");
  await expect(page.getByTestId("status-counts")).toContainText("Retired");
  for (const feed of [
    "feed-arrivals",
    "feed-rising",
    "feed-sunsets",
    "feed-retirements",
    "feed-below-top",
  ])
    await expect(page.getByTestId(feed)).toBeVisible();
  // The mocked catalogue lists 8 models, so the others are absent from it: Retired (only absence
  // from the catalogue or a passed expiration date retires a model, never a run of zero days).
  await expect(
    page.getByTestId("feed-retirements").getByTestId("status-badge").first(),
  ).toBeVisible();
  const timeline = await reveal(page, "lifecycle-timeline");
  await expect(timeline.locator("svg[data-chart]")).toBeVisible();
  await tableRoundTrip(page, "lifecycle-timeline", "Announced retirement");
  const trend = await reveal(page, "lifecycle-trend");
  await trend.getByRole("button", { name: "Launch/retire markers" }).click();
  await expect(trend.getByRole("button", { name: "Launch/retire markers" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("status badges appear in the models table and the leaderboard", async ({ page }) => {
  await page.goto("/models");
  await expect(page.getByTestId("models-table").getByTestId("status-badge").first()).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("leaderboard").getByTestId("status-badge").first()).toBeVisible();
});

test("sources in sample mode shows only the Vercel views, with a note and the caveat", async ({
  page,
}) => {
  await page.goto("/sources");
  await expect(page.getByText("Different marketplaces, different customers").first()).toBeVisible();
  await expect(page.getByTestId("sources-sample-note")).toBeVisible();
  const vercel = await reveal(page, "sources-vercel");
  await expect(vercel.getByTestId("citation").first()).toContainText("AI Gateway Leaderboard Data");
  await expect(vercel.getByTestId("citation").first()).toContainText("CC BY 4.0");
  await tableRoundTrip(page, "sources-earn", "Spend ÷ tokens");
  await reveal(page, "sources-models");
  // Sample OpenRouter data is synthetic: no cross-source comparison is drawn from it.
  for (const id of ["sources-openrouter", "sources-divergence", "sources-rho"])
    await expect(page.getByTestId(id)).toHaveCount(0);
});

test("static pages make no rankings or OpenRouter request", async ({ page }) => {
  const data: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/\/data\/(rankings|vercel-[a-z]+)\.json|openrouter\.ai/.test(url)) data.push(url);
  });
  for (const path of [
    "/privacy",
    "/terms",
    "/support",
    "/settings",
    "/methodology",
    "/disclosures",
    "/no-such-page",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  }
  await page.waitForLoadState("networkidle");
  expect(data).toEqual([]);
});

test("compare defaults to three models and keeps the selection in ?m=", async ({ page }) => {
  await page.goto("/compare");
  const picker = page.getByTestId("compare-picker");
  await expect(picker.getByRole("button", { name: /^Remove / })).toHaveCount(3);
  await expect(page.getByTestId("compare-verdict")).toContainText("carries the most tokens");
  const before = await page.evaluate(() => history.length);
  await picker
    .getByRole("button", { name: /^Remove / })
    .first()
    .click();
  await expect(picker.getByRole("button", { name: /^Remove / })).toHaveCount(2);
  await expect(page).toHaveURL(/[?&]m=[^&]+,[^&]+/);
  expect(await page.evaluate(() => history.length)).toBe(before);
  const url = page.url();
  await page.goto(url);
  await expect(
    page.getByTestId("compare-picker").getByRole("button", { name: /^Remove / }),
  ).toHaveCount(2);
  await picker.locator("#compare-add").selectOption({ index: 1 });
  await picker.getByRole("button", { name: "Add" }).click();
  await expect(picker.getByRole("button", { name: /^Remove / })).toHaveCount(3);
  await reveal(page, "compare-indexed");
  await reveal(page, "compare-ranks");
  await tableRoundTrip(page, "compare-growth", "90% lower");
  await expect(page.getByTestId("compare-growth")).toContainText("bootstrap");
  await reveal(page, "compare-prices");
});

test("insights shows anomalies, regimes, waterfall, cohorts and concentration", async ({
  page,
}) => {
  await page.goto("/insights");
  await reveal(page, "anomaly-chart");
  await reveal(page, "regime-chart");
  await tableRoundTrip(page, "regime-chart", "Typical tokens/day");
  await page.getByRole("radio", { name: "Models" }).click();
  await expect(page.getByTestId("anomaly-chart")).toBeVisible();
  await reveal(page, "anomaly-log");
  await tableRoundTrip(page, "growth-waterfall", "Contribution to growth");
  await reveal(page, "cohort-chart");
  await reveal(page, "hhi-insight");
  await tableRoundTrip(page, "concentration-chart", "Gini");
});

test("disclosures: timeline, no-official-totals note, shares apart, labelled estimates", async ({
  page,
}) => {
  await page.goto("/disclosures");
  await expect(page.getByTestId("no-official-totals")).toContainText(
    "Anthropic, Meta, xAI and Mistral have published no official token totals",
  );
  const chart = await reveal(page, "disclosure-timeline");
  await expect(chart.locator("svg[data-chart] path").first()).toBeVisible();
  await tableRoundTrip(page, "disclosure-timeline", "Basis");
  await expect(page.getByTestId("disclosure-shares")).toContainText("%");
  const estimates = await reveal(page, "estimates");
  await expect(
    estimates.getByRole("heading", { name: "Analyst estimates (not official)" }),
  ).toBeVisible();
  await expect(estimates.getByTestId("estimate").first()).toContainText("Analyst estimate");
  await expect(page.getByTestId("disclosure").first()).not.toContainText("Analyst estimate");
});

test("view state round-trips through the URL without new history entries", async ({ page }) => {
  await page.goto("/models?w=30&company=anthropic&merge=0");
  await expect(page.getByRole("radio", { name: "30D" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("company-filter")).toHaveValue("anthropic");
  await expect(page.getByRole("button", { name: "Merge variants" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  const rows = page.getByTestId("models-table").locator("tbody tr");
  await expect(rows.first()).toContainText("Anthropic");
  const count = await rows.count();
  for (let i = 0; i < Math.min(count, 5); i++) await expect(rows.nth(i)).toContainText("Anthropic");

  const before = await page.evaluate(() => history.length);
  await page.getByRole("radio", { name: "1Y" }).click();
  await expect(page).toHaveURL(/w=365/);
  await page.getByTestId("company-filter").selectOption("all");
  await expect(page).not.toHaveURL(/company=/);
  expect(await page.evaluate(() => history.length)).toBe(before);

  await page.goto("/insights?w=7&company=openai");
  await expect(page.getByRole("radio", { name: "7D" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("company-filter")).toHaveValue("openai");
});

test("copy link copies the current view", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/lifecycle?w=90");
  await page.getByTestId("company-filter").selectOption("anthropic");
  await expect(page).toHaveURL(/company=anthropic/);
  await page.getByTestId("copy-link").click();
  await expect(page.getByTestId("copy-link")).toContainText("Copied");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("/lifecycle?");
  expect(text).toContain("company=anthropic");
  expect(text).toContain("w=90");
});

test("live mode still works with the new pages and recomputes them", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("OpenRouter API key", { exact: true }).fill("sk-or-e2e-not-a-real-key");
  await page.getByRole("button", { name: "Save OpenRouter key" }).click();
  await expect(page.getByTestId("live-badge").first()).toContainText("LIVE");
  await page.goto("/lifecycle");
  await expect(page.getByTestId("live-badge").first()).toBeVisible();
  await expect(page.getByTestId("status-counts")).toBeVisible();
  await page.goto("/insights");
  await expect(page.getByTestId("anomaly-chart")).toBeVisible();
  await expect(page.getByTestId("citation").first()).toContainText("Licensed under CC BY 4.0");
});
