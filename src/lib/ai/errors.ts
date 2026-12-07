import type { ProviderId } from "./ids";

import { PROVIDER_META } from "./registry";

export type ProviderErrorKind =
  | "missing_key"
  | "auth"
  | "rate_limit"
  | "not_found"
  | "bad_request"
  | "server"
  | "network"
  | "refusal"
  | "truncated"
  | "invalid_response"
  | "aborted";

const RETRYABLE: ReadonlySet<ProviderErrorKind> = new Set(["rate_limit", "server", "network"]);

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly provider: ProviderId;
  readonly status: number | null;
  /** Actionable guidance shown under the error message. */
  readonly hint: string | null;
  /** Server-suggested wait before retrying, in milliseconds. */
  readonly retryAfterMs: number | null;

  constructor(options: {
    kind: ProviderErrorKind;
    provider: ProviderId;
    message: string;
    status?: number | null;
    hint?: string | null;
    retryAfterMs?: number | null;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "ProviderError";
    this.kind = options.kind;
    this.provider = options.provider;
    this.status = options.status ?? null;
    this.hint = options.hint ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.kind) && !(this.kind === "network" && this.provider === "ollama");
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError") ||
    (error instanceof ProviderError && error.kind === "aborted")
  );
}

function label(provider: ProviderId): string {
  return PROVIDER_META[provider].label;
}

export function ollamaOriginHint(): string {
  const origin = typeof window === "undefined" ? "<this site's origin>" : window.location.origin;
  return (
    `Make sure Ollama is running and allows requests from this page: set OLLAMA_ORIGINS=${origin} ` +
    "(or OLLAMA_ORIGINS=*) and restart Ollama. Also check the base URL in Settings."
  );
}

export function hintFor(
  kind: ProviderErrorKind,
  provider: ProviderId,
  model?: string,
): string | null {
  switch (kind) {
    case "missing_key":
      return `Open Settings and add your ${label(provider)} API key.`;
    case "auth":
      return `${label(provider)} rejected the API key. Check it was copied fully, is active, and has billing or credits enabled.`;
    case "rate_limit":
      return "You hit a rate limit or quota. Wait a minute and try again, or check usage limits on your provider dashboard.";
    case "not_found":
      return `Model "${model ?? "unknown"}" was not found. Check the model name in Settings.`;
    case "network":
      return provider === "ollama"
        ? ollamaOriginHint()
        : `Couldn't reach ${label(provider)}. Check your connection; a browser extension or network policy may be blocking the request.`;
    case "server":
      return `${label(provider)} is having trouble right now. Try again shortly.`;
    case "refusal":
      return "The model declined this request. Try again, or try another model.";
    case "truncated":
      return "The response was cut off. Try a shorter question, or a model with a larger output limit.";
    case "invalid_response":
      return "The model's answer didn't match the expected format. Try again or switch to a more capable model.";
    case "bad_request":
      return "The provider rejected the request. Check the model name in Settings.";
    case "aborted":
      return null;
  }
}

export function kindFromStatus(status: number): ProviderErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "not_found";
  if (status === 408 || status === 429) return "rate_limit";
  if (status >= 500) return "server";
  return "bad_request";
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

/** Extracts a readable message from the many error body shapes providers use. */
export function extractErrorMessage(body: string): string | null {
  try {
    const json: unknown = JSON.parse(body);
    if (json && typeof json === "object") {
      const record = json as Record<string, unknown>;
      const err = record.error;
      if (typeof err === "string") return err;
      if (err && typeof err === "object") {
        const message = (err as Record<string, unknown>).message;
        if (typeof message === "string") return message;
      }
      if (typeof record.message === "string") return record.message;
    }
  } catch {
    // not JSON
  }
  const trimmed = body.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 300) : null;
}

export async function errorFromResponse(
  provider: ProviderId,
  response: Response,
  model?: string,
): Promise<ProviderError> {
  const body = await response.text().catch(() => "");
  const kind = kindFromStatus(response.status);
  const detail = extractErrorMessage(body);
  return new ProviderError({
    kind,
    provider,
    status: response.status,
    message: `${label(provider)} error ${response.status}${detail ? `: ${detail}` : ""}`,
    hint: hintFor(kind, provider, model),
    retryAfterMs: parseRetryAfter(response.headers.get("retry-after")),
  });
}

/** Normalises fetch rejections (network/CORS failures and aborts). */
export function errorFromFetchFailure(provider: ProviderId, error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (isAbortError(error)) {
    return new ProviderError({
      kind: "aborted",
      provider,
      message: "Request cancelled.",
      cause: error,
    });
  }
  return new ProviderError({
    kind: "network",
    provider,
    message: `Network error while contacting ${label(provider)}.`,
    hint: hintFor("network", provider),
    cause: error,
  });
}

export function missingKeyError(provider: ProviderId): ProviderError {
  return new ProviderError({
    kind: "missing_key",
    provider,
    message: `No API key saved for ${label(provider)}.`,
    hint: hintFor("missing_key", provider),
  });
}

/** Serialisable view of an error for UI state. */
export interface ErrorInfo {
  message: string;
  hint: string | null;
  kind: ProviderErrorKind | "unknown";
}

export function toErrorInfo(error: unknown): ErrorInfo {
  if (error instanceof ProviderError) {
    return { message: error.message, hint: error.hint, kind: error.kind };
  }
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return { message, hint: null, kind: "unknown" };
}
