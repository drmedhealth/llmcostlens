import type { ProviderId } from "../ids";

import { missingKeyError } from "../errors";
import { guardStream, request } from "../http";
import { readSSE } from "../stream";
import type { ChatMessage, FetchLike, LLMProvider, ProviderRuntimeConfig } from "../types";

interface ChatCompletionMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatCompletionChunk {
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
}

export function toOpenAIMessages(
  system: string,
  messages: readonly ChatMessage[],
): ChatCompletionMessage[] {
  return [
    { role: "system", content: system },
    ...messages.map((message): ChatCompletionMessage => ({
      role: message.role,
      content: message.text,
    })),
  ];
}

export interface OpenAICompatibleOptions {
  id: Extract<ProviderId, "openai" | "openrouter">;
  baseUrl: string;
  extraHeaders?: Record<string, string>;
  /** Cheap authenticated request used by "Test connection". */
  testPath: (model: string) => string;
  fetchImpl?: FetchLike;
}

/** Shared adapter for OpenAI and OpenAI-compatible APIs (OpenRouter). */
export function createOpenAICompatibleProvider(
  config: ProviderRuntimeConfig,
  options: OpenAICompatibleOptions,
): LLMProvider {
  const { id, baseUrl, fetchImpl } = options;
  const { model } = config;

  const headers = (): Record<string, string> => {
    if (!config.apiKey) throw missingKeyError(id);
    return { Authorization: `Bearer ${config.apiKey}`, ...options.extraHeaders };
  };

  return {
    id,
    model,

    async *streamText({ system, messages, signal }) {
      const response = await request({
        provider: id,
        model,
        url: `${baseUrl}/chat/completions`,
        headers: headers(),
        signal,
        fetchImpl,
        body: { model, stream: true, messages: toOpenAIMessages(system, messages) },
      });
      for await (const data of guardStream(id, readSSE(response))) {
        if (data === "[DONE]") return;
        let chunk: ChatCompletionChunk;
        try {
          chunk = JSON.parse(data) as ChatCompletionChunk;
        } catch {
          continue; // keep-alive comments or partial frames
        }
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      }
    },

    async testConnection(signal) {
      await request({
        provider: id,
        model,
        url: `${baseUrl}${options.testPath(model)}`,
        headers: headers(),
        signal,
        fetchImpl,
      });
    },
  };
}
