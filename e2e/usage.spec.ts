import { expect, test } from "@playwright/test";

import { mockNetwork } from "./fixtures/openrouter";

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

test("the sample file shows spend by model, per day, savings to test and tips", async ({
  page,
}) => {
  await page.goto("/my-usage");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your AI spend");
  await page.getByRole("button", { name: "Try a sample file" }).click();
  await expect(page.getByTestId("usage-loaded")).toContainText("150 rows");
  const results = page.getByTestId("usage-results");
  await expect(results).toBeVisible();
  await expect(page.getByTestId("usage-by-model")).toBeVisible();
  await expect(page.getByTestId("usage-by-day")).toBeVisible();
  await expect(page.getByTestId("usage-savings")).toContainText("Cheaper models to test");
  await expect(page.getByTestId("usage-tips")).toContainText("input");
  // The unknown fine-tune is listed but flagged as not priced.
  await page.getByTestId("usage-by-model").getByRole("button", { name: "View as table" }).click();
  await expect(page.getByTestId("usage-by-model").getByRole("table")).toContainText(
    "not in OpenRouter's list",
  );
});

test("an uploaded wide CSV (one column per model) is detected and analysed", async ({ page }) => {
  await page.goto("/my-usage");
  await page.getByTestId("usage-file").setInputFiles({
    name: "activity.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,anthropic/claude-sonnet-5.5,x-ai/grok-4.5,Total\n2026-12-01,$12.00,$3.00,$15.00\n2026-12-02,$10.00,$2.50,$12.50\n",
    ),
  });
  await expect(page.getByTestId("usage-loaded")).toContainText("activity.csv");
  await expect(page.getByLabel("One column per model (a chart export)")).toBeChecked();
  await expect(page.getByTestId("usage-results")).toContainText("$27.50");
});

test("a non-CSV file is refused with a clear message", async ({ page }) => {
  await page.goto("/my-usage");
  await page.getByTestId("usage-file").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from([0x89, 0x50]),
  });
  await expect(page.getByRole("alert").filter({ hasText: "CSV file" })).toContainText(
    "choose a CSV file",
  );
});

test("the key check reads one key's spend from OpenRouter and clears the field", async ({
  page,
}) => {
  let auth = "";
  await page.route("https://openrouter.ai/api/v1/key", async (route) => {
    auth = route.request().headers()["authorization"] ?? "";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          usage: 42.5,
          usage_daily: 1.25,
          usage_weekly: 8,
          usage_monthly: 20,
          limit: 50,
          limit_remaining: 7.5,
        },
      }),
    });
  });
  await page.goto("/my-usage");
  const box = page.getByTestId("key-check");
  await box.getByLabel("OpenRouter API key").fill("sk-or-test-123");
  await box.getByRole("button", { name: "Check spend" }).click();
  await expect(page.getByTestId("key-check-result")).toContainText("$1.25");
  await expect(page.getByTestId("key-check-result")).toContainText("$7.50 of $50.00");
  expect(auth).toBe("Bearer sk-or-test-123");
  await expect(box.getByLabel("OpenRouter API key")).toHaveValue("");
});
