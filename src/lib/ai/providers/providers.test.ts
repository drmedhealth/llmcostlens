import { describe, expect, it } from "vitest";

import { collect, createFetchMock, jsonResponse, streamResponse } from "@/test/fetchMock";

import { createGeminiProvider } from "./gemini";
import { createOllamaProvider } from "./ollama";
import { createOpenAIProvider } from "./openai";
import { createOpenRouterProvider } from "./openrouter";

const request = { system: "SYS", messages: [{ role: "user" as const, text: "Hello" }] };

describe("OpenAI-compatible providers", () => {
  it("streams chat completion deltas with the system prompt first", async () => {
    const { fetchImpl, requests } = createFetchMock([
      streamResponse([
        'data: {"choices":[{"delta":{"content":"Take "}}]}\n\n',
        ": keep-alive\n\n",
        'data: {"choices":[{"delta":{"content":"500 mg."}}]}\n\ndata: [DONE]\n\n',
      ]),
    ]);
    const provider = createOpenAIProvider(
      { id: "openai", apiKey: "sk-test", model: "gpt-5.5", baseUrl: null },
      fetchImpl,
    );
    expect(await collect(provider.streamText(request))).toBe("Take 500 mg.");
    expect(requests[0]?.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(requests[0]?.body).toMatchObject({
      model: "gpt-5.5",
      stream: true,
      messages: [
        { role: "system", content: "SYS" },
        { role: "user", content: "Hello" },
      ],
    });
    expect(new Headers(requests[0]?.init?.headers).get("authorization")).toBe("Bearer sk-test");
  });

  it("refuses to call without a key", async () => {
    const { fetchImpl } = createFetchMock([]);
    const provider = createOpenRouterProvider(
      { id: "openrouter", apiKey: null, model: "x", baseUrl: null },
      fetchImpl,
    );
    await expect(collect(provider.streamText(request))).rejects.toMatchObject({
      kind: "missing_key",
    });
  });

  it("maps HTTP errors to friendly provider errors", async () => {
    const { fetchImpl } = createFetchMock([
      new Response(JSON.stringify({ error: { message: "bad key" } }), { status: 401 }),
    ]);
    const provider = createOpenAIProvider(
      { id: "openai", apiKey: "sk", model: "gpt-5.5", baseUrl: null },
      fetchImpl,
    );
    await expect(provider.testConnection()).rejects.toMatchObject({ kind: "auth" });
  });
});

describe("Gemini", () => {
  it("streams text and skips thought parts", async () => {
    const { fetchImpl, requests } = createFetchMock([
      streamResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"hmm","thought":true},{"text":"Hola"}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":" mundo"}]},"finishReason":"STOP"}]}\n\n',
      ]),
    ]);
    const provider = createGeminiProvider(
      { id: "gemini", apiKey: "AIza", model: "gemini-3.8-flash", baseUrl: null },
      fetchImpl,
    );
    expect(await collect(provider.streamText(request))).toBe("Hola mundo");
    expect(requests[0]?.url).toContain(":streamGenerateContent?alt=sse");
    expect(requests[0]?.body).toMatchObject({ systemInstruction: { parts: [{ text: "SYS" }] } });
  });

  it("reports safety blocks as refusals", async () => {
    const { fetchImpl } = createFetchMock([
      streamResponse(['data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n']),
    ]);
    const provider = createGeminiProvider(
      { id: "gemini", apiKey: "AIza", model: "m", baseUrl: null },
      fetchImpl,
    );
    await expect(collect(provider.streamText(request))).rejects.toMatchObject({ kind: "refusal" });
  });
});

describe("Ollama", () => {
  it("streams NDJSON from the local endpoint without a key", async () => {
    const { fetchImpl, requests } = createFetchMock([
      streamResponse([
        '{"message":{"content":"Rest "}}\n',
        '{"message":{"content":"today."},"done":true}\n',
      ]),
    ]);
    const provider = createOllamaProvider(
      { id: "ollama", apiKey: null, model: "llama3.3", baseUrl: "http://localhost:11434/" },
      fetchImpl,
    );
    expect(await collect(provider.streamText(request))).toBe("Rest today.");
    expect(requests[0]?.url).toBe("http://localhost:11434/api/chat");
  });

  it("explains how to pull a missing model", async () => {
    const { fetchImpl } = createFetchMock([jsonResponse({ models: [{ name: "gemma3:latest" }] })]);
    const provider = createOllamaProvider(
      { id: "ollama", apiKey: null, model: "llama3.3", baseUrl: null },
      fetchImpl,
    );
    await expect(provider.testConnection()).rejects.toMatchObject({
      kind: "not_found",
      hint: expect.stringContaining("ollama pull llama3.3"),
    });
  });
});
