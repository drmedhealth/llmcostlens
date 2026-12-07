import { createGeminiProvider } from "./providers/gemini";
import { createOllamaProvider } from "./providers/ollama";
import { createOpenAIProvider } from "./providers/openai";
import { createOpenRouterProvider } from "./providers/openrouter";
import type { LLMProvider, ProviderRuntimeConfig } from "./types";

/**
 * Creates the adapter for the configured provider. The Anthropic SDK is loaded on demand so it
 * stays out of the first-load bundle; the other adapters are thin fetch wrappers.
 */
export async function createProvider(config: ProviderRuntimeConfig): Promise<LLMProvider> {
  switch (config.id) {
    case "anthropic": {
      const { createAnthropicProvider } = await import("./providers/anthropic");
      return createAnthropicProvider(config);
    }
    case "openai":
      return createOpenAIProvider(config);
    case "gemini":
      return createGeminiProvider(config);
    case "openrouter":
      return createOpenRouterProvider(config);
    case "ollama":
      return createOllamaProvider(config);
  }
}

export type { LLMProvider, ProviderRuntimeConfig } from "./types";
