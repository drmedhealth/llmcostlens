import Anthropic from "@anthropic-ai/sdk";

import { ProviderError, hintFor, missingKeyError, type ProviderErrorKind } from "../errors";
import type { ChatMessage, LLMProvider, ProviderRuntimeConfig } from "../types";

type BetaMessageParam = Anthropic.Beta.BetaMessageParam;
type BetaMessage = Anthropic.Beta.BetaMessage;

/** The subset of the SDK client the adapter uses (injectable for tests). */
export type AnthropicClient = Pick<Anthropic, "beta" | "models">;

/** Streaming, so a generous cap: a long narrative is never cut off mid-sentence. */
const MAX_TOKENS = 64_000;
/** Server-side refusal fallback: a declined request is retried on a fallback model in-call. */
const BETAS: Anthropic.Beta.AnthropicBeta[] = ["server-side-fallback-2026-07-01"];
/**
 * Narrating a precomputed summary is careful but not deep reasoning. Set explicitly so a future
 * change to the model's default effort can't silently alter cost or latency.
 */
const EFFORT = "medium" as const;

export function createAnthropicClient(apiKey: string): AnthropicClient {
  return new Anthropic({
    apiKey,
    // Keys never touch an LLMCostLens server: the browser calls Anthropic directly (BYOK).
    dangerouslyAllowBrowser: true,
    // A half-finished stream can't be retried transparently; the UI offers "Try again".
    maxRetries: 0,
  });
}

export function toAnthropicMessages(messages: readonly ChatMessage[]): BetaMessageParam[] {
  return messages.map((message) => ({ role: message.role, content: message.text }));
}

function kindForSdkError(error: unknown): ProviderErrorKind | null {
  if (error instanceof Anthropic.APIUserAbortError) return "aborted";
  if (error instanceof Anthropic.APIConnectionError) return "network";
  if (error instanceof Anthropic.AuthenticationError) return "auth";
  if (error instanceof Anthropic.PermissionDeniedError) return "auth";
  if (error instanceof Anthropic.NotFoundError) return "not_found";
  if (error instanceof Anthropic.RateLimitError) return "rate_limit";
  if (error instanceof Anthropic.InternalServerError) return "server";
  if (error instanceof Anthropic.BadRequestError) return "bad_request";
  if (error instanceof Anthropic.APIError) return "bad_request";
  return null;
}

export function mapAnthropicError(error: unknown, model: string): ProviderError {
  if (error instanceof ProviderError) return error;
  const kind = kindForSdkError(error) ?? "network";
  const status = error instanceof Anthropic.APIError ? (error.status ?? null) : null;
  const detail = error instanceof Error ? error.message : String(error);
  return new ProviderError({
    kind,
    provider: "anthropic",
    status,
    message: kind === "aborted" ? "Request cancelled." : `Anthropic: ${detail}`,
    hint: hintFor(kind, "anthropic", model),
    cause: error,
  });
}

/** Always inspect stop_reason: a refusal or truncation must never look like a finished answer. */
export function assertUsableMessage(message: BetaMessage): void {
  if (message.stop_reason === "refusal") {
    const explanation = message.stop_details?.explanation;
    throw new ProviderError({
      kind: "refusal",
      provider: "anthropic",
      message: explanation
        ? `The model declined: ${explanation}`
        : "The model declined this request.",
      hint: hintFor("refusal", "anthropic"),
    });
  }
  if (message.stop_reason === "max_tokens") {
    throw new ProviderError({
      kind: "truncated",
      provider: "anthropic",
      message: "The response hit the output token limit.",
      hint: hintFor("truncated", "anthropic"),
    });
  }
}

export function createAnthropicProvider(
  config: ProviderRuntimeConfig,
  createClient: (apiKey: string) => AnthropicClient = createAnthropicClient,
): LLMProvider {
  const { apiKey, model } = config;
  const client = (): AnthropicClient => {
    if (!apiKey) throw missingKeyError("anthropic");
    return createClient(apiKey);
  };

  // claude-opus-5-5 always thinks adaptively, so `thinking` is omitted, and sampling params
  // (temperature/top_p/top_k) must not be sent. Only text deltas reach the UI.
  return {
    id: "anthropic",
    model,

    async *streamText({ system, messages, signal }) {
      try {
        const stream = client().beta.messages.stream(
          {
            model,
            max_tokens: MAX_TOKENS,
            betas: BETAS,
            fallbacks: "default",
            system,
            messages: toAnthropicMessages(messages),
            output_config: { effort: EFFORT },
          },
          { signal },
        );
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            yield event.delta.text;
          }
        }
        assertUsableMessage(await stream.finalMessage());
      } catch (error) {
        throw mapAnthropicError(error, model);
      }
    },

    async testConnection(signal) {
      try {
        await client().models.retrieve(model, undefined, { signal });
      } catch (error) {
        throw mapAnthropicError(error, model);
      }
    },
  };
}
