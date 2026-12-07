import { buildDataset, type Dataset } from "@/lib/data/normalize";
import type { ModelRecord, RankingRow } from "@/lib/data/schemas";

export const DATES = Array.from({ length: 40 }, (_, i) =>
  new Date(Date.UTC(2026, 9, 1) + i * 86_400_000).toISOString().slice(0, 10),
);

/** Small synthetic dataset: Anthropic grows, OpenAI flat, a Google model enters late. */
export function rows(): RankingRow[] {
  const out: RankingRow[] = [];
  DATES.forEach((date, i) => {
    out.push({
      date,
      model_permaslug: "anthropic/claude-sonnet-5.5-20260928",
      total_tokens: 1000 * Math.exp(0.05 * i),
    });
    out.push({ date, model_permaslug: "openai/gpt-6-sol-20260922", total_tokens: 800 });
    out.push({ date, model_permaslug: "openai/gpt-6-sol-20260922:free", total_tokens: 100 });
    if (i >= 30)
      out.push({ date, model_permaslug: "google/gemini-4-neon-20261118", total_tokens: 500 });
    out.push({ date, model_permaslug: "other", total_tokens: 300 });
  });
  return out;
}

export const MODELS: ModelRecord[] = [
  {
    id: "anthropic/claude-sonnet-5.5",
    slug: "anthropic/claude-sonnet-5.5-20260928",
    name: "Anthropic: Test Sonnet 5.5",
    created: Date.UTC(2026, 8, 28) / 1000,
    context: 200_000,
    prompt: 0.000002,
    completion: 0.00001,
    tokenizer: "Claude",
    open: false,
  },
  {
    id: "openai/gpt-6-sol",
    slug: "openai/gpt-6-sol-20260922",
    name: "OpenAI: Test GPT-6 Sol",
    created: Date.UTC(2026, 8, 22) / 1000,
    context: 400_000,
    prompt: 0.000001,
    completion: 0.000004,
    tokenizer: "GPT",
    open: false,
  },
];

export function dataset(mergeVariants = true, models: ModelRecord[] = MODELS): Dataset {
  return buildDataset({
    rows: rows(),
    meta: { as_of: "2026-11-09T00:00:00Z" },
    models,
    mergeVariants,
  });
}
