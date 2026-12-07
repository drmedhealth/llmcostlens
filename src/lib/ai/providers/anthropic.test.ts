import { describe, expect, it, vi } from "vitest";

import { collect } from "@/test/fetchMock";

import { createAnthropicProvider, type AnthropicClient } from "./anthropic";

interface StreamEvent {
  type: string;
  delta?: { type: string; text?: string };
}

function fakeClient(events: StreamEvent[], final: Record<string, unknown>) {
  const stream = vi.fn((_params: Record<string, unknown>) => ({
    async *[Symbol.asyncIterator]() {
      for (const event of events) yield event;
    },
    finalMessage: async () => final,
  }));
  const client = { beta: { messages: { stream } }, models: { retrieve: vi.fn() } };
  return { client: client as unknown as AnthropicClient, stream };
}

const request = { system: "SYS", messages: [{ role: "user" as const, text: "Doc" }] };
const config = { id: "anthropic" as const, apiKey: "k", model: "claude-opus-5-5", baseUrl: null };

describe("Anthropic provider", () => {
  it("streams text deltas with the documented Opus 5.5 parameters", async () => {
    const { client, stream } = fakeClient(
      [
        { type: "content_block_delta", delta: { type: "thinking_delta" } },
        { type: "content_block_delta", delta: { type: "text_delta", text: "Rest " } },
        { type: "content_block_delta", delta: { type: "text_delta", text: "today." } },
      ],
      { stop_reason: "end_turn", content: [] },
    );
    const provider = createAnthropicProvider(config, () => client);
    expect(await collect(provider.streamText(request))).toBe("Rest today.");
    const params = stream.mock.calls[0]?.[0];
    expect(params).toMatchObject({
      model: "claude-opus-5-5",
      system: "SYS",
      fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"],
      output_config: { effort: "medium" },
      messages: [{ role: "user", content: "Doc" }],
    });
    // No sampling parameters or thinking budget on this model.
    expect(params).not.toHaveProperty("temperature");
    expect(params).not.toHaveProperty("thinking");
  });

  it("turns a refusal into an error instead of a silent partial answer", async () => {
    const { client } = fakeClient([], {
      stop_reason: "refusal",
      stop_details: { explanation: "policy" },
      content: [],
    });
    const provider = createAnthropicProvider(config, () => client);
    await expect(collect(provider.streamText(request))).rejects.toMatchObject({ kind: "refusal" });
  });

  it("flags truncated output", async () => {
    const { client } = fakeClient([], { stop_reason: "max_tokens", content: [] });
    const provider = createAnthropicProvider(config, () => client);
    await expect(collect(provider.streamText(request))).rejects.toMatchObject({
      kind: "truncated",
    });
  });

  it("requires a key", async () => {
    const provider = createAnthropicProvider({ ...config, apiKey: null });
    await expect(collect(provider.streamText(request))).rejects.toMatchObject({
      kind: "missing_key",
    });
  });
});
