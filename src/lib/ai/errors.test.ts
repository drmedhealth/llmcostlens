import { describe, expect, it } from "vitest";

import {
  errorFromFetchFailure,
  errorFromResponse,
  extractErrorMessage,
  kindFromStatus,
  toErrorInfo,
} from "./errors";

describe("kindFromStatus", () => {
  it.each([
    [401, "auth"],
    [403, "auth"],
    [404, "not_found"],
    [429, "rate_limit"],
    [500, "server"],
    [529, "server"],
    [400, "bad_request"],
  ] as const)("maps %i to %s", (status, kind) => {
    expect(kindFromStatus(status)).toBe(kind);
  });
});

describe("errorFromResponse", () => {
  it("produces helpful per-provider messages", async () => {
    const response = new Response(JSON.stringify({ error: { message: "Incorrect API key" } }), {
      status: 401,
    });
    const error = await errorFromResponse("openai", response, "gpt-5");
    expect(error.kind).toBe("auth");
    expect(error.message).toContain("Incorrect API key");
    expect(error.hint).toMatch(/OpenAI rejected the API key/);
  });

  it("parses Retry-After", async () => {
    const response = new Response("slow down", { status: 429, headers: { "retry-after": "2" } });
    const error = await errorFromResponse("gemini", response);
    expect(error.retryAfterMs).toBe(2000);
    expect(error.retryable).toBe(true);
  });
});

describe("errorFromFetchFailure", () => {
  it("gives Ollama a CORS / OLLAMA_ORIGINS hint", () => {
    const error = errorFromFetchFailure("ollama", new TypeError("Failed to fetch"));
    expect(error.kind).toBe("network");
    expect(error.hint).toContain("OLLAMA_ORIGINS");
  });

  it("recognises aborts", () => {
    const error = errorFromFetchFailure("openai", new DOMException("Aborted", "AbortError"));
    expect(error.kind).toBe("aborted");
  });
});

describe("extractErrorMessage / toErrorInfo", () => {
  it("reads common error shapes", () => {
    expect(extractErrorMessage('{"error":"model not found"}')).toBe("model not found");
    expect(extractErrorMessage('{"message":"bad"}')).toBe("bad");
    expect(extractErrorMessage("")).toBeNull();
  });

  it("serialises unknown errors", () => {
    expect(toErrorInfo(new Error("boom"))).toEqual({
      message: "boom",
      hint: null,
      kind: "unknown",
    });
  });
});
