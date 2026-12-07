import {
  ModelsResponseSchema,
  RankingsResponseSchema,
  toModelRecord,
  type ModelRecord,
  type RankingsResponse,
} from "./schemas";

export const OPENROUTER_API = "https://openrouter.ai/api/v1";
export const RANKINGS_PATH = "/datasets/rankings-daily";
/** The Data API refuses spans longer than this many days. */
export const MAX_SPAN_DAYS = 366;
/** The dataset starts here; earlier start dates are clamped. */
export const DATASET_START = "2025-01-01";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type DataErrorKind = "auth" | "rate_limit" | "network" | "server" | "invalid";

export class DataError extends Error {
  readonly kind: DataErrorKind;
  readonly status: number | null;
  /** Seconds to wait, when the server sent Retry-After on a 429. */
  readonly retryAfter: number | null;

  constructor(
    kind: DataErrorKind,
    message: string,
    status: number | null = null,
    retryAfter: number | null = null,
  ) {
    super(message);
    this.name = "DataError";
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const DAY_MS = 86_400_000;

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return toIsoDate(new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS));
}

/** Inclusive window of `days` days ending at `end`, clamped to the dataset start. */
export function windowEndingAt(end: string, days = MAX_SPAN_DAYS): { start: string; end: string } {
  const span = Math.max(1, Math.min(MAX_SPAN_DAYS, Math.floor(days)));
  const start = addDays(end, -(span - 1));
  return { start: start < DATASET_START ? DATASET_START : start, end };
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.round((date - Date.now()) / 1000)) : null;
}

async function errorFromResponse(response: Response): Promise<DataError> {
  const status = response.status;
  let detail = "";
  try {
    detail = (await response.text()).slice(0, 200);
  } catch {
    // Body is optional context only.
  }
  if (status === 401 || status === 403) {
    return new DataError("auth", "OpenRouter rejected the key. Check it in Settings.", status);
  }
  if (status === 429) {
    return new DataError(
      "rate_limit",
      "OpenRouter rate limit reached (30 requests a minute, 500 a day). Backing off.",
      status,
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }
  if (status >= 500)
    return new DataError("server", `OpenRouter is having trouble (${status}).`, status);
  return new DataError(
    "invalid",
    `OpenRouter returned ${status}${detail ? `: ${detail}` : ""}`,
    status,
  );
}

async function getJson(fetchImpl: FetchLike, url: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new DataError("network", "Could not reach OpenRouter. Check your connection.");
  }
  if (!response.ok) throw await errorFromResponse(response);
  try {
    return await response.json();
  } catch {
    throw new DataError("invalid", "OpenRouter sent a response that is not JSON.", response.status);
  }
}

export function rankingsUrl(start: string, end: string): string {
  const params = new URLSearchParams({ start_date: start, end_date: end });
  return `${OPENROUTER_API}${RANKINGS_PATH}?${params.toString()}`;
}

/**
 * Daily token rankings (top 50 public models per day plus one `other` row). Needs any
 * OpenRouter key. The key is used for this one request and never stored by this module.
 */
export async function fetchRankings(options: {
  apiKey: string;
  start: string;
  end: string;
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
}): Promise<RankingsResponse> {
  const { apiKey, start, end, signal } = options;
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const body = await getJson(fetchImpl, rankingsUrl(start, end), {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    signal,
    cache: "no-store",
  });
  const parsed = RankingsResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new DataError("invalid", "OpenRouter rankings did not match the expected format.");
  }
  return parsed.data;
}

/** Public model list with pricing. No key needed. */
export async function fetchModels(
  options: {
    fetchImpl?: FetchLike;
    signal?: AbortSignal;
  } = {},
): Promise<ModelRecord[]> {
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const body = await getJson(fetchImpl, `${OPENROUTER_API}/models`, {
    headers: { Accept: "application/json" },
    signal: options.signal,
  });
  const parsed = ModelsResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new DataError("invalid", "OpenRouter models did not match the expected format.");
  }
  return parsed.data.data.map(toModelRecord);
}
