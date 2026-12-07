import type { ProviderConfig, ProviderId } from "./ids";

export interface ModelOption {
  id: string;
  /** Short human hint shown next to the id, e.g. "best accuracy". */
  note: string;
}

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  defaultModel: string;
  /** Models offered in the Settings dropdown. Any other id can be entered via "Custom model…". */
  modelOptions: readonly ModelOption[];
  requiresKey: boolean;
  defaultBaseUrl: string | null;
  keyUrl: string | null;
  keyPlaceholder: string;
  note: string;
}

export const PROVIDER_META: Readonly<Record<ProviderId, ProviderMeta>> = {
  anthropic: {
    id: "anthropic",
    label: "Anthropic",
    defaultModel: "claude-opus-5-5",
    modelOptions: [
      { id: "claude-opus-5-5", note: "best accuracy" },
      { id: "claude-sonnet-5-5", note: "faster, lower cost" },
      { id: "claude-haiku-5-5", note: "fastest, lowest cost" },
    ],
    requiresKey: true,
    defaultBaseUrl: null,
    keyUrl: "https://platform.claude.com/settings/keys",
    keyPlaceholder: "sk-ant-…",
    note: "Default. Streams directly from your browser with the official SDK.",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-5.5",
    modelOptions: [
      { id: "gpt-5.5", note: "best accuracy" },
      { id: "gpt-5.4-mini", note: "faster, lower cost" },
    ],
    requiresKey: true,
    defaultBaseUrl: null,
    keyUrl: "https://platform.openai.com/api-keys",
    keyPlaceholder: "sk-…",
    note: "Chat Completions, streamed.",
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-3.8-flash",
    modelOptions: [
      { id: "gemini-3.8-flash", note: "recommended" },
      { id: "gemini-3.6-flash", note: "previous version" },
      { id: "gemini-3.5-flash-lite", note: "lowest cost" },
    ],
    requiresKey: true,
    defaultBaseUrl: null,
    keyUrl: "https://aistudio.google.com/apikey",
    keyPlaceholder: "AIza…",
    note: "streamGenerateContent, streamed.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    defaultModel: "anthropic/claude-opus-5.5",
    modelOptions: [
      { id: "anthropic/claude-opus-5.5", note: "best accuracy" },
      { id: "anthropic/claude-sonnet-5.5", note: "faster, lower cost" },
      { id: "openai/gpt-5.5", note: "OpenAI" },
      { id: "google/gemini-3.8-flash", note: "Google" },
    ],
    requiresKey: true,
    defaultBaseUrl: null,
    keyUrl: "https://openrouter.ai/settings/keys",
    keyPlaceholder: "sk-or-…",
    note: "One key, many models. The same key also turns on live rankings data.",
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local)",
    defaultModel: "llama3.3",
    modelOptions: [
      { id: "llama3.3", note: "recommended" },
      { id: "qwen2.5", note: "good multilingual" },
      { id: "gemma3", note: "smaller" },
    ],
    requiresKey: false,
    defaultBaseUrl: "http://localhost:11434",
    keyUrl: null,
    keyPlaceholder: "Not required",
    note: "Runs on your machine, so the summary never leaves it. Requires OLLAMA_ORIGINS to allow this site.",
  },
};

export const DEFAULT_PROVIDER: ProviderId = "anthropic";

export function defaultProviderConfig(id: ProviderId): ProviderConfig {
  const meta = PROVIDER_META[id];
  return { model: meta.defaultModel, baseUrl: meta.defaultBaseUrl };
}
