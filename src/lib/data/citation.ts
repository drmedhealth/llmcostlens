import type { RankingsMeta } from "./schemas";

export const OPENROUTER_RANKINGS_URL = "https://openrouter.ai/rankings";
export const CC_BY_URL = "https://creativecommons.org/licenses/by/4.0/";

/** Formats `meta.as_of` (ISO timestamp or date) for the citation line, in UTC. */
export function formatAsOf(asOf: string): string {
  const t = Date.parse(asOf);
  if (!Number.isFinite(t)) return asOf;
  const iso = new Date(t).toISOString();
  // Date-only values keep their date; timestamps show minutes in UTC.
  return /T\d/.test(asOf) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : iso.slice(0, 10);
}

/**
 * The CC BY 4.0 attribution required wherever OpenRouter data is shown or exported.
 * Wording is fixed: do not shorten it.
 */
export function citation(meta: Pick<RankingsMeta, "as_of" | "sample">): string {
  if (meta.sample) {
    // Synthetic token counts are not OpenRouter data; only the model names and prices are.
    return `SAMPLE DATA: synthetic token counts, not real usage (generated ${formatAsOf(meta.as_of)}). Model names and list prices: OpenRouter (openrouter.ai).`;
  }
  return `Source: OpenRouter (openrouter.ai/rankings), as of ${formatAsOf(meta.as_of)}. Licensed under CC BY 4.0.`;
}
