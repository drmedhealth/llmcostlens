import { BRAND } from "@/lib/config/site";

import type { FetchLike, LLMProvider, ProviderRuntimeConfig } from "../types";
import { createOpenAICompatibleProvider } from "./openai-compatible";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export function createOpenRouterProvider(
  config: ProviderRuntimeConfig,
  fetchImpl?: FetchLike,
): LLMProvider {
  // Optional app-attribution headers documented by OpenRouter.
  const extraHeaders: Record<string, string> = { "X-Title": BRAND.name };
  if (typeof window !== "undefined") extraHeaders["HTTP-Referer"] = window.location.origin;
  return createOpenAICompatibleProvider(config, {
    id: "openrouter",
    baseUrl: OPENROUTER_BASE_URL,
    extraHeaders,
    // Validates the key without spending tokens.
    testPath: () => "/key",
    fetchImpl,
  });
}
