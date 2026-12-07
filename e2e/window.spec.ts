import { expect, test } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

test("the overview opens on the latest full day, labelled in Eastern time", async ({ page }) => {
  await page.goto("/");
  const windows = page.getByRole("radiogroup", { name: "Date window" });
  await expect(windows.getByRole("radio", { name: "1D" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("window-label")).toContainText("Latest full day");
  await expect(page.getByTestId("window-label")).toContainText(/7 PM – .* 7 PM E[SD]T/);
  await expect(page.getByTestId("kpi-strip")).toContainText("Tokens · latest day");
  // The share chart keeps a 30-day backdrop instead of collapsing to one point.
  await page.getByTestId("share-chart").getByRole("button", { name: "View as table" }).click();
  await expect(page.getByTestId("share-chart").getByRole("table").getByRole("row")).toHaveCount(31);

  await windows.getByRole("radio", { name: "7D" }).click();
  await expect(page.getByTestId("window-label")).toContainText("7 days");
  await expect(page).toHaveURL(/w=7/);
});

test("returning visitors move to the new default once", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem(
        "llmcostlens.settings.v1",
        JSON.stringify({ state: { windowChoice: "7" }, version: 1 }),
      );
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto("/models");
  const windows = page.getByRole("radiogroup", { name: "Date window" });
  await expect(windows.getByRole("radio", { name: "1D" })).toHaveAttribute("aria-checked", "true");
  // A choice made after the move sticks.
  await windows.getByRole("radio", { name: "30D" }).click();
  await page.goto("/models");
  await expect(windows.getByRole("radio", { name: "30D" })).toHaveAttribute("aria-checked", "true");
});
