import { ProviderError } from "../errors";
import { guardStream, request } from "../http";
import { readNDJSON } from "../stream";
import type { ChatMessage, FetchLike, LLMProvider, ProviderRuntimeConfig } from "../types";

export const OLLAMA_DEFAULT_URL = "http://localhost:11434";

interface OllamaMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface OllamaChatResponse {
  message?: { content?: string };
  done?: boolean;
  error?: string;
}

interface OllamaTagsResponse {
  models?: { name: string; model?: string }[];
}

export function toOllamaMessages(
  system: string,
  messages: readonly ChatMessage[],
): OllamaMessage[] {
  return [
    { role: "system", content: system },
    ...messages.map((message): OllamaMessage => ({ role: message.role, content: message.text })),
  ];
}

export function normaliseBaseUrl(url: string | null): string {
  return (url?.trim() || OLLAMA_DEFAULT_URL).replace(/\/+$/, "");
}

function stripLatest(name: string): string {
  return name.replace(/:latest$/, "");
}

export function createOllamaProvider(
  config: ProviderRuntimeConfig,
  fetchImpl?: FetchLike,
): LLMProvider {
  const { model } = config;
  const baseUrl = normaliseBaseUrl(config.baseUrl);

  return {
    id: "ollama",
    model,

    async *streamText({ system, messages, signal }) {
      const response = await request({
        provider: "ollama",
        model,
        url: `${baseUrl}/api/chat`,
        signal,
        fetchImpl,
        body: { model, stream: true, messages: toOllamaMessages(system, messages) },
      });
      for await (const raw of guardStream("ollama", readNDJSON(response))) {
        const chunk = raw as OllamaChatResponse;
        if (chunk.error) {
          throw new ProviderError({
            kind: "bad_request",
            provider: "ollama",
            message: `Ollama: ${chunk.error}`,
          });
        }
        if (chunk.message?.content) yield chunk.message.content;
        if (chunk.done) return;
      }
    },

    async testConnection(signal) {
      const response = await request({
        provider: "ollama",
        model,
        url: `${baseUrl}/api/tags`,
        signal,
        fetchImpl,
      });
      const json = (await response.json()) as OllamaTagsResponse;
      const installed = (json.models ?? []).map((m) => stripLatest(m.name));
      if (!installed.includes(stripLatest(model))) {
        throw new ProviderError({
          kind: "not_found",
          provider: "ollama",
          message: `Ollama is running, but model "${model}" isn't installed.`,
          hint: `Run \`ollama pull ${model}\`${installed.length ? ` or pick one of: ${installed.join(", ")}` : ""}.`,
        });
      }
    },
  };
}
