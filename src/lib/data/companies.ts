/**
 * One shared company table for every source. OpenRouter slug prefixes, Vercel AI Gateway lab ids
 * and Vercel model-name rules all resolve to the same canonical company id here, so the two
 * sources can be compared like with like. Unknown ids fall through unchanged and are
 * auto-labelled, so a new company appears without a code change. Covered by tests.
 */

export const OTHER_COMPANY = "other";

/** Display labels by canonical company id. */
export const COMPANY_LABELS: Readonly<Record<string, string>> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  "x-ai": "xAI",
  deepseek: "DeepSeek",
  qwen: "Alibaba Qwen",
  meta: "Meta",
  mistralai: "Mistral",
  moonshotai: "Moonshot",
  "z-ai": "Zhipu Z.ai",
  minimax: "MiniMax",
  amazon: "Amazon",
  microsoft: "Microsoft",
  nvidia: "NVIDIA",
  cohere: "Cohere",
  xiaomi: "Xiaomi",
  baidu: "Baidu",
  tencent: "Tencent",
  bytedance: "ByteDance",
  perplexity: "Perplexity",
  stepfun: "StepFun",
  inclusionai: "inclusionAI",
  "ibm-granite": "IBM Granite",
  nousresearch: "Nous Research",
  openrouter: "OpenRouter",
  liquid: "Liquid AI",
  sakana: "Sakana AI",
  upstage: "Upstage",
  writer: "Writer",
  [OTHER_COMPANY]: "All other models",
};

/**
 * Every known alias -> canonical company id, for both sources. OpenRouter publishes some
 * companies under several prefixes (Meta as `meta-llama`, ByteDance as `bytedance-seed`), and
 * Vercel names labs differently (`xai`, `alibaba`, `mistral`).
 */
export const COMPANY_ALIASES: Readonly<Record<string, string>> = {
  // OpenRouter slug prefixes
  "meta-llama": "meta",
  "bytedance-seed": "bytedance",
  // Vercel AI Gateway lab ids
  xai: "x-ai",
  spacexai: "x-ai",
  alibaba: "qwen",
  zai: "z-ai",
  zhipu: "z-ai",
  mistral: "mistralai",
  moonshot: "moonshotai",
};

/** Canonical company id for an OpenRouter prefix or a Vercel lab id (lower-cased, trimmed). */
export function canonicalCompanyId(id: string): string {
  const key = id.trim().replace(/^~/, "").toLowerCase();
  return COMPANY_ALIASES[key] ?? key;
}

/** Title-cases an unknown id: "motif-technologies" -> "Motif Technologies". */
export function prettifyPrefix(prefix: string): string {
  return prefix
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => (part.length <= 2 ? part.toUpperCase() : part[0]?.toUpperCase() + part.slice(1)))
    .join(" ");
}

export function companyLabel(companyId: string): string {
  return COMPANY_LABELS[companyId] ?? prettifyPrefix(companyId);
}

/** True when the id (after aliasing) is in the label table, i.e. a company we know by name. */
export function isKnownCompany(id: string): boolean {
  return canonicalCompanyId(id) in COMPANY_LABELS;
}

/**
 * Monograms for company badges: our own lettering in each company's chart colour, used instead
 * of third-party logos (trademarks). Unknown companies get initials from their label.
 */
export const COMPANY_MONOGRAMS: Readonly<Record<string, string>> = {
  anthropic: "A",
  openai: "O",
  google: "G",
  "x-ai": "x",
  deepseek: "DS",
  qwen: "Q",
  meta: "M",
  mistralai: "Mi",
  moonshotai: "Mo",
  "z-ai": "Z",
  minimax: "MM",
  amazon: "Am",
  microsoft: "Ms",
  nvidia: "NV",
  cohere: "Co",
  xiaomi: "Xi",
  baidu: "Bd",
  tencent: "T",
  bytedance: "BD",
  perplexity: "Px",
  stepfun: "St",
  inclusionai: "iA",
  "ibm-granite": "IB",
  nousresearch: "N",
  openrouter: "OR",
  liquid: "Lq",
  sakana: "Sk",
  upstage: "Up",
  writer: "W",
  [OTHER_COMPANY]: "+",
};

export function companyMonogram(companyId: string): string {
  const known = COMPANY_MONOGRAMS[companyId];
  if (known) return known;
  const words = companyLabel(companyId).split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1
      ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`
      : (words[0] ?? "?").slice(0, 2);
  return letters || "?";
}
