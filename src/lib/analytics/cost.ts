import type { ModelInfo } from "@/lib/data/normalize";

/** Default share of tokens assumed to be prompt (input) tokens. */
export const DEFAULT_PROMPT_SHARE = 0.8;

export const SPEND_CAVEAT =
  "Estimated at list price; ignores caching, discounts, free and BYOK traffic. Rankings give total tokens only, so the prompt/completion split is an assumption you control.";

export function clampShare(p: number): number {
  if (!Number.isFinite(p)) return DEFAULT_PROMPT_SHARE;
  return Math.min(1, Math.max(0, p));
}

/**
 * Blended list price per token: p * prompt + (1 - p) * completion. Null when either price is
 * unknown, so a missing price never silently counts as free.
 */
export function blendedPrice(
  model: Pick<ModelInfo, "promptPrice" | "completionPrice">,
  promptShare: number,
): number | null {
  const { promptPrice, completionPrice } = model;
  if (promptPrice == null || completionPrice == null) return null;
  const p = clampShare(promptShare);
  return p * promptPrice + (1 - p) * completionPrice;
}

/** Estimated spend in USD for `tokens` at the blended list price; null when price unknown. */
export function estimatedSpend(
  model: Pick<ModelInfo, "promptPrice" | "completionPrice">,
  tokens: number,
  promptShare: number,
): number | null {
  const price = blendedPrice(model, promptShare);
  return price == null ? null : price * tokens;
}

/** USD per million tokens, the unit price pages use. */
export function perMillion(pricePerToken: number | null): number | null {
  return pricePerToken == null ? null : pricePerToken * 1_000_000;
}
