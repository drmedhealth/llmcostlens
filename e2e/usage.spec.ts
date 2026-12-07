import AxeBuilder from "@axe-core/playwright";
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
  await expect(page.getByTestId("usage-loaded")).toContainText("225 rows");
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
  await expect(page.getByRole("alert").filter({ hasText: "JSON file" })).toContainText(
    "choose a CSV or JSON file",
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

test("advanced analysis: forecast, budget, spikes, keys, providers, change and what-if", async ({
  page,
}) => {
  await page.goto("/my-usage");
  await page.getByRole("button", { name: "Try a sample file" }).click();
  await expect(page.getByTestId("usage-runrate")).toContainText("vs the week before");

  const fc = page.getByTestId("usage-forecast");
  await expect(fc).toContainText("Projected month end");
  await fc.getByLabel("Monthly budget (USD)").fill("50");
  await expect(page.getByTestId("budget-status")).toContainText("over budget");
  // The budget survives a reload (only that number is stored).
  await page.reload();
  await page.getByRole("button", { name: "Try a sample file" }).click();
  await expect(page.getByTestId("usage-forecast").getByLabel("Monthly budget (USD)")).toHaveValue(
    "50",
  );

  await expect(page.getByTestId("usage-anomalies")).toContainText("27 Nov 2026");
  await expect(page.getByTestId("usage-anomalies")).toContainText(/grok/i);
  await expect(page.getByTestId("usage-anomalies")).toContainText("research-agent");
  await expect(page.getByTestId("usage-by-group")).toContainText("research-agent");
  await expect(page.getByTestId("usage-by-provider")).toContainText("Anthropic");
  await expect(page.getByTestId("usage-change")).toContainText("What changed");
  await expect(page.getByTestId("usage-units")).toContainText("$ / request");

  const sim = page.getByTestId("usage-simulator");
  await sim.getByLabel("Traffic sent as batch jobs").fill("50");
  await expect(page.getByTestId("sim-saving")).toContainText("Save");
});

test("a JSON export (OpenRouter activity shape) is recognised", async ({ page }) => {
  await page.goto("/my-usage");
  await page.getByTestId("usage-file").setInputFiles({
    name: "activity.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        data: [
          {
            date: "2026-12-01",
            model: "anthropic/claude-sonnet-5.5",
            model_permaslug: "a",
            provider_name: "Anthropic",
            usage: 4,
            byok_usage_inference: 0,
            requests: 10,
            prompt_tokens: 900000,
            completion_tokens: 100000,
            reasoning_tokens: 0,
            cached_tokens: 300000,
          },
          {
            date: "2026-12-02",
            model: "anthropic/claude-sonnet-5.5",
            model_permaslug: "a",
            provider_name: "Anthropic",
            usage: 6,
            byok_usage_inference: 0,
            requests: 12,
            prompt_tokens: 1200000,
            completion_tokens: 150000,
            reasoning_tokens: 0,
            cached_tokens: 400000,
          },
        ],
      }),
    ),
  });
  await expect(page.getByTestId("usage-loaded")).toContainText("recognised as OpenRouter activity");
  await expect(page.getByTestId("usage-results")).toContainText("$10.00");
  await expect(page.getByTestId("usage-cache")).toContainText("Cache hit rate");
});

test("the activity import reads OpenRouter /activity with a management key", async ({ page }) => {
  let auth = "";
  await page.route("https://openrouter.ai/api/v1/activity", async (route) => {
    auth = route.request().headers()["authorization"] ?? "";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [
          {
            date: "2026-12-05",
            model: "x-ai/grok-4.5",
            model_permaslug: "g",
            provider_name: "xAI",
            usage: 2.5,
            byok_usage_inference: 0,
            requests: 3,
            prompt_tokens: 1000,
            completion_tokens: 500,
            reasoning_tokens: 0,
            cached_tokens: 0,
          },
        ],
      }),
    });
  });
  await page.goto("/my-usage");
  const box = page.getByTestId("activity-import");
  await box.locator("summary").click();
  await box.getByLabel("OpenRouter management key").fill("sk-or-mgmt-test");
  await box.getByRole("button", { name: "Import activity" }).click();
  await expect(page.getByTestId("usage-loaded")).toContainText("OpenRouter activity, last 30 days");
  await expect(page.getByTestId("usage-results")).toContainText("$2.50");
  expect(auth).toBe("Bearer sk-or-mgmt-test");
  await expect(box.getByLabel("OpenRouter management key")).toHaveValue("");
});

test.describe("results with the sample loaded", () => {
  test.describe.configure({ timeout: 90_000 });
  for (const theme of ["light", "dark"] as const) {
    test(`${theme}: no serious or critical axe violations`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.goto("/my-usage");
      await page.getByRole("button", { name: "Try a sample file" }).click();
      await expect(page.getByTestId("usage-simulator")).toBeVisible();
      await page.waitForTimeout(600);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .exclude("canvas")
        .analyze();
      const bad = results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => ({
          id: v.id,
          nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(" ")} :: ${n.failureSummary}`),
        }));
      expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
    });
  }

  for (const width of [320, 390, 768]) {
    test(`no sideways scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/my-usage");
      await page.getByRole("button", { name: "Try a sample file" }).click();
      await expect(page.getByTestId("usage-simulator")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
