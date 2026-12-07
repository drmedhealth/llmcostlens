import { describe, expect, it } from "vitest";

import {
  DataError,
  addDays,
  fetchModels,
  fetchRankings,
  rankingsUrl,
  windowEndingAt,
} from "./openrouter";

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });

describe("dates", () => {
  it("builds a 366-day window", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(windowEndingAt("2026-12-06")).toEqual({ start: "2025-12-06", end: "2026-12-06" });
    expect(rankingsUrl("2026-12-01", "2026-12-02")).toContain(
      "start_date=2026-12-01&end_date=2026-12-02",
    );
  });
});

describe("fetchRankings", () => {
  it("sends the bearer key and parses rows", async () => {
    let auth = "";
    const result = await fetchRankings({
      apiKey: "sk-or-test",
      start: "2026-12-01",
      end: "2026-12-02",
      fetchImpl: async (_url, init) => {
        auth = new Headers(init?.headers).get("authorization") ?? "";
        return json({
          data: [{ date: "2026-12-01", model_permaslug: "a/b", total_tokens: "5" }],
          meta: { as_of: "now" },
        });
      },
    });
    expect(auth).toBe("Bearer sk-or-test");
    expect(result.data[0]?.total_tokens).toBe(5);
  });

  it.each([
    [401, "auth"],
    [429, "rate_limit"],
    [503, "server"],
    [400, "invalid"],
  ])("maps HTTP %s to %s", async (status, kind) => {
    const error = await fetchRankings({
      apiKey: "k",
      start: "2026-12-01",
      end: "2026-12-02",
      fetchImpl: async () => new Response("no", { status, headers: { "retry-after": "30" } }),
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DataError);
    expect((error as DataError).kind).toBe(kind);
    if (kind === "rate_limit") expect((error as DataError).retryAfter).toBe(30);
  });

  it("maps a thrown fetch to a network error", async () => {
    const error = await fetchRankings({
      apiKey: "k",
      start: "2026-12-01",
      end: "2026-12-02",
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    }).catch((e: unknown) => e);
    expect((error as DataError).kind).toBe("network");
  });
});

describe("fetchModels", () => {
  it("returns compact records without a key", async () => {
    const models = await fetchModels({
      fetchImpl: async () =>
        json({ data: [{ id: "x/y", name: "X: Y", pricing: { prompt: "0", completion: "0" } }] }),
    });
    expect(models[0]).toMatchObject({ id: "x/y", slug: "x/y", prompt: 0 });
  });
});
