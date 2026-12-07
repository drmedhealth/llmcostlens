import { describe, expect, it } from "vitest";

import { detectColumns, detectCostUnit, parseCsv, toRecords } from "./csv";
import { jsonToTable, looksLikeJson } from "./json";

/** Field names confirmed from the providers' API docs (December 2026). */
describe("column detection on real field names", () => {
  it("OpenRouter /activity", () => {
    const h = [
      "date",
      "model",
      "model_permaslug",
      "endpoint_id",
      "provider_name",
      "usage",
      "byok_usage_inference",
      "requests",
      "prompt_tokens",
      "completion_tokens",
      "reasoning_tokens",
      "cached_tokens",
    ];
    expect(detectColumns(h)).toEqual({
      date: 0,
      model: 1,
      provider: 4,
      cost: 5,
      requests: 7,
      promptTokens: 8,
      completionTokens: 9,
      reasoningTokens: 10,
      cachedTokens: 11,
    });
  });

  it("OpenAI organization usage", () => {
    const h = [
      "bucket_start",
      "object",
      "input_tokens",
      "output_tokens",
      "num_model_requests",
      "input_cached_tokens",
      "input_uncached_tokens",
      "input_text_tokens",
      "input_cache_write_tokens",
      "input_cache_write_30m_tokens",
      "model",
      "project_id",
      "api_key_id",
    ];
    const map = detectColumns(h);
    expect(map).toMatchObject({
      date: 0,
      promptTokens: 2,
      completionTokens: 3,
      requests: 4,
      cachedTokens: 5,
      cacheWriteTokens: 8,
      model: 10,
      group: 11,
    });
  });

  it("Anthropic usage report adds cache columns back into input", () => {
    const h = [
      "bucket_start",
      "uncached_input_tokens",
      "cache_creation.ephemeral_5m_input_tokens",
      "cache_creation.ephemeral_1h_input_tokens",
      "cache_read_input_tokens",
      "output_tokens",
      "server_tool_use.web_search_requests",
      "model",
      "workspace_id",
      "cache_creation_input_tokens",
    ];
    const map = detectColumns(h);
    expect(map).toMatchObject({
      date: 0,
      promptTokens: 1,
      cachedTokens: 4,
      completionTokens: 5,
      model: 7,
      group: 8,
      cacheWriteTokens: 9,
    });
    expect(map.requests).toBeUndefined();
    const rows = toRecords(
      {
        headers: h,
        rows: [["2026-12-01T00:00:00Z", "100", "20", "5", "300", "50", "2", "claude-x", "w", "25"]],
      },
      map,
    );
    expect(rows[0]?.promptTokens).toBe(425);
    expect(rows[0]?.tokens).toBe(475);
  });

  it("Google Cloud Billing cost table picks Cost, not usage dates or micros", () => {
    const h = [
      "Project name",
      "Service description",
      "SKU description",
      "Usage start date",
      "Usage end date",
      "Usage amount",
      "Usage unit",
      "Cost in micros",
      "List cost",
      "Cost",
    ];
    const map = detectColumns(h);
    expect(map.cost).toBe(9);
    expect(map.date).toBe(3);
    expect(map.model).toBe(2);
    expect(detectCostUnit(h, { cost: 7 })).toBe("micros");
    expect(detectCostUnit(h, map)).toBe("usd");
  });

  it("LiteLLM and Langfuse spellings", () => {
    expect(
      detectColumns([
        "request_id",
        "api_key",
        "spend",
        "total_tokens",
        "prompt_tokens",
        "completion_tokens",
        "startTime",
        "model",
        "cache_hit",
      ]),
    ).toMatchObject({
      group: 1,
      cost: 2,
      tokens: 3,
      promptTokens: 4,
      completionTokens: 5,
      date: 6,
      model: 7,
    });
    expect(
      detectColumns([
        "id",
        "traceId",
        "startTime",
        "model",
        "inputUsage",
        "outputUsage",
        "totalUsage",
        "inputCost",
        "outputCost",
        "totalCost",
      ]),
    ).toMatchObject({
      date: 2,
      model: 3,
      promptTokens: 4,
      completionTokens: 5,
      tokens: 6,
      cost: 9,
    });
  });

  it("scales cents and micros to dollars", () => {
    const t = parseCsv("date,model,amount_cents\n2026-12-01,a/b,250\n");
    const map = detectColumns(t.headers);
    expect(detectCostUnit(t.headers, map)).toBe("cents");
    expect(toRecords(t, map, { costUnit: "cents" })[0]?.cost).toBeCloseTo(2.5);
  });
});

describe("JSON import", () => {
  it("reads an OpenRouter /activity response", () => {
    const j = jsonToTable(
      JSON.stringify({
        data: [
          {
            date: "2026-12-01",
            model: "anthropic/claude-sonnet-5.5",
            model_permaslug: "x",
            endpoint_id: "e",
            provider_name: "Anthropic",
            usage: 1.5,
            byok_usage_inference: 0,
            requests: 3,
            prompt_tokens: 900,
            completion_tokens: 100,
            reasoning_tokens: 0,
            cached_tokens: 400,
          },
        ],
      }),
    );
    expect(j.shape).toBe("OpenRouter activity");
    const r = toRecords(j.table, detectColumns(j.table.headers))[0];
    expect(r).toMatchObject({
      date: "2026-12-01",
      cost: 1.5,
      cachedTokens: 400,
      provider: "Anthropic",
      tokens: 1000,
    });
  });

  it("unbuckets OpenAI usage and Anthropic cost reports", () => {
    const oa = jsonToTable(
      JSON.stringify({
        object: "page",
        data: [
          {
            object: "bucket",
            start_time: 1796083200,
            end_time: 1796169600,
            results: [
              {
                object: "x",
                input_tokens: 10,
                output_tokens: 5,
                num_model_requests: 1,
                model: "gpt-6-luna",
              },
            ],
          },
        ],
      }),
    );
    expect(oa.shape).toBe("OpenAI usage");
    expect(toRecords(oa.table, detectColumns(oa.table.headers))[0]).toMatchObject({
      date: "2026-12-01",
      model: "gpt-6-luna",
      tokens: 15,
      requests: 1,
    });

    const an = jsonToTable(
      JSON.stringify({
        data: [
          {
            starting_at: "2026-12-01T00:00:00Z",
            ending_at: "2026-12-02T00:00:00Z",
            results: [
              {
                currency: "USD",
                amount: "123.45",
                cost_type: "tokens",
                token_type: "output_tokens",
                description: "Claude Opus 5.5 Usage",
                model: "claude-opus-5-5",
              },
            ],
          },
        ],
        has_more: false,
      }),
    );
    expect(an.shape).toBe("Anthropic cost report");
    expect(an.costUnit).toBe("cents");
    const map = detectColumns(an.table.headers);
    expect(toRecords(an.table, map, { costUnit: an.costUnit })[0]?.cost).toBeCloseTo(1.2345);
  });

  it("reads JSON Lines and rejects non-JSON", () => {
    const j = jsonToTable('{"model":"a","cost":1}\n{"model":"b","cost":2}\n');
    expect(j.table.rows).toHaveLength(2);
    expect(() => jsonToTable("not json")).toThrow(/not valid JSON/);
    expect(looksLikeJson("x.csv", " [1]")).toBe(true);
    expect(looksLikeJson("x.csv", "a,b")).toBe(false);
  });
});
