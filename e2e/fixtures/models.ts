/**
 * Tiny SYNTHETIC stand-in for OpenRouter's /api/v1/models: made-up names, dates and prices.
 * The real catalogue is never copied into this repository.
 */
const FAKE: [slug: string, name: string, prompt: number, completion: number][] = [
  ["anthropic/claude-sonnet-5.5-20260928", "Anthropic: Test Sonnet", 2, 10],
  ["anthropic/claude-4.5-sonnet-20250929", "Anthropic: Test Sonnet Old", 2, 10],
  ["openai/gpt-oss-120b", "OpenAI: Test OSS", 0.05, 0.2],
  ["google/gemini-3.1-flash-lite-20260507", "Google: Test Flash Lite", 0.1, 0.4],
  ["x-ai/grok-4.5-20260708", "xAI: Test Grok", 1, 5],
  ["qwen/qwen3.5-9b-20260310", "Qwen: Test Small", 0.03, 0.1],
  ["deepseek/deepseek-v4-flash-20260731", "DeepSeek: Test Flash", 0.2, 0.8],
  ["z-ai/glm-5.3-flashx-20260918", "Z.ai: Test FlashX", 0.1, 0.3],
];

export function modelsBody(): string {
  return JSON.stringify({
    data: FAKE.map(([slug, name, prompt, completion], i) => ({
      id: slug.replace(/-\d{8}$/, ""),
      canonical_slug: slug,
      name,
      created: 1_760_000_000 + i * 86_400,
      context_length: 200_000,
      pricing: { prompt: String(prompt / 1e6), completion: String(completion / 1e6) },
      architecture: { tokenizer: "Test" },
    })),
  });
}
