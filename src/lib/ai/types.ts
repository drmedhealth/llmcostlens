import type { ProviderId } from "./ids";

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface StreamTextRequest {
  system: string;
  messages: readonly ChatMessage[];
  signal?: AbortSignal;
}

/**
 * Common interface every provider adapter implements. LLMCostLens only needs streamed plain
 * text (the analyst narration) and a cheap connection check for Settings.
 */
export interface LLMProvider {
  readonly id: ProviderId;
  readonly model: string;
  /** Streams plain text deltas. */
  streamText(request: StreamTextRequest): AsyncGenerator<string, void, undefined>;
  /** Cheap authenticated request to verify the key/model/endpoint. */
  testConnection(signal?: AbortSignal): Promise<void>;
}

export interface ProviderRuntimeConfig {
  id: ProviderId;
  apiKey: string | null;
  model: string;
  baseUrl: string | null;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
