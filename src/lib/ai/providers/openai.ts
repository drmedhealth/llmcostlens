import type { FetchLike, LLMProvider, ProviderRuntimeConfig } from "../types";
import { createOpenAICompatibleProvider } from "./openai-compatible";

export const OPENAI_BASE_URL = "https://api.openai.com/v1";

export function createOpenAIProvider(
  config: ProviderRuntimeConfig,
  fetchImpl?: FetchLike,
): LLMProvider {
  return createOpenAICompatibleProvider(config, {
    id: "openai",
    baseUrl: OPENAI_BASE_URL,
    testPath: (model) => `/models/${encodeURIComponent(model)}`,
    fetchImpl,
  });
}
