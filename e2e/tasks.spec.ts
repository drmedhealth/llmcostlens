import { expect, test } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

test("tasks page shows the treemap, KPIs, citation and a selectable task ranking", async ({
  page,
}) => {
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Top models by task");
  const panel = page.getByTestId("task-treemap");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("task-kpis")).toContainText("Biggest task");
  await expect(panel.getByTestId("citation").first()).toContainText("SAMPLE DATA");

  // Selecting a tile switches the detail ranking to that task.
  const tile = panel.getByRole("button", { name: /^Debugging \(Code\)/ });
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("task-detail")).toContainText("Debugging: top models");
  await expect(page.getByTestId("task-detail").getByTestId("company-badge").first()).toBeVisible();

  // Request share re-ranks; the table view lists every task.
  await page.getByRole("radio", { name: "Request share" }).click();
  await panel.getByRole("button", { name: "View as table" }).click();
  await expect(panel.getByRole("table").getByRole("row")).toHaveCount(15);
});

test("overview explains its scope and badges the leaderboard companies", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("scope-callout")).toContainText("not each company's total");
  await expect(
    page.getByTestId("scope-callout").getByRole("link", { name: "Company-reported totals" }),
  ).toHaveAttribute("href", "/disclosures");
  // Desktop shows the badge in the Company column; the phone-only copy next to the name is hidden.
  await expect(
    page.getByTestId("leaderboard").locator('[data-testid="company-badge"]:visible').first(),
  ).toBeVisible();
});
