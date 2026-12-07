import { z } from "zod";

export const PROVIDER_IDS = ["anthropic", "openai", "gemini", "openrouter", "ollama"] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const ProviderConfigSchema = z.object({
  model: z.string().trim().min(1, "Model name is required"),
  /** Only used by providers with a configurable endpoint (Ollama). */
  baseUrl: z.string().trim().nullable(),
});
export type ProviderConfig = z.infer<typeof ProviderConfigSchema>;
