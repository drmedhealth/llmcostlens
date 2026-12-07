/**
 * Brand and URLs live here and only here, so the project can be renamed or moved to a new
 * domain by editing one file (plus `render.yaml` and the README).
 */
export const BRAND = {
  name: "LLMCostLens",
  /** Short tagline used in titles and the hero. */
  tagline: "Where the AI world's tokens go, live",
  developer: "Dr. Nilesh Panchal",
} as const;

export const REPO_URL = "https://github.com/drmedhealth/llmcostlens";
/** Production domain. Override with NEXT_PUBLIC_SITE_URL. */
export const DEFAULT_SITE_URL = "https://llmcostlens.com";

const LOCAL_HOST = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i;

/**
 * Public site URL for canonical links, OpenGraph, sitemap and robots. `NEXT_PUBLIC_SITE_URL`
 * overrides the default, except that a production build never points metadata at localhost.
 */
export function resolveSiteUrl(envUrl: string | undefined, nodeEnv: string | undefined): string {
  const candidate = envUrl?.trim();
  if (!candidate) return DEFAULT_SITE_URL;
  if (nodeEnv === "production" && LOCAL_HOST.test(candidate)) return DEFAULT_SITE_URL;
  return candidate.replace(/\/+$/, "");
}

export const SITE_URL = resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL, process.env.NODE_ENV);

export const SITE = {
  name: BRAND.name,
  title: `${BRAND.name}: live AI token usage and estimated spend, by company and model`,
  description:
    "Open-source, browser-only analytics of how many tokens the AI world uses on OpenRouter, by company and model (Claude, GPT, Gemini, Grok, DeepSeek, Qwen and more), with estimated spend at list price, market concentration and trend statistics. Bring your own key.",
  url: SITE_URL,
  repoUrl: REPO_URL,
  issuesUrl: `${REPO_URL}/issues`,
  newIssueUrl: `${REPO_URL}/issues/new/choose`,
  developer: BRAND.developer,
} as const;

/** Shown wherever companies are compared on token counts. */
export const TOKENIZER_CAVEAT =
  "Tokenizers differ between companies, so the same text can be a different number of tokens. Compare volumes across companies with care.";

/** Never let a figure read as a company's true total. */
export const SCOPE_NOTE =
  "OpenRouter is one marketplace, skewed to developers and agents. These are not any company's total usage.";
