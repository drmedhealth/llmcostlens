import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { MOCK_NARRATION, anthropicSse } from "./anthropic";
import { modelsBody } from "./models";

const snapshot = JSON.parse(
  readFileSync(join(process.cwd(), "public/data/rankings.json"), "utf8"),
) as {
  data: unknown[];
  meta: Record<string, unknown>;
};

/** The shipped rows, re-labelled as a live API response (no `sample` flag). */
export function liveRankingsBody(): string {
  const { sample: _sample, ...meta } = snapshot.meta;
  return JSON.stringify({
    data: snapshot.data,
    meta: { ...meta, as_of: "2026-12-06T09:30:00Z", version: "e2e" },
  });
}

/**
 * Every external host is intercepted: tests never reach openrouter.ai or an AI provider.
 * Returns the list of external requests made.
 */
export async function mockNetwork(
  page: Page,
  options: { modelsFail?: boolean } = {},
): Promise<string[]> {
  const calls: string[] = [];
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1).*/, async (route) => {
    const url = route.request().url();
    calls.push(`${route.request().method()} ${url}`);
    if (url.startsWith("https://openrouter.ai/api/v1/models")) {
      if (options.modelsFail) return route.fulfill({ status: 503, body: "unavailable" });
      return route.fulfill({ status: 200, contentType: "application/json", body: modelsBody() });
    }
    if (url.startsWith("https://openrouter.ai/api/v1/datasets/rankings-daily")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: liveRankingsBody(),
      });
    }
    if (url.startsWith("https://api.anthropic.com/")) {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: '{"id":"claude-opus-5-5"}',
        });
      }
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream" },
        body: anthropicSse(MOCK_NARRATION),
      });
    }
    return route.abort();
  });
  return calls;
}
