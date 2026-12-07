import type { ProviderId } from "./ids";

import { errorFromFetchFailure, errorFromResponse } from "./errors";
import type { FetchLike } from "./types";

export interface HttpRequestOptions {
  provider: ProviderId;
  model: string;
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
}

/** fetch wrapper that converts network failures and non-2xx replies to ProviderErrors. */
export async function request(options: HttpRequestOptions): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  let response: Response;
  try {
    response = await fetchImpl(options.url, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: {
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    throw errorFromFetchFailure(options.provider, error);
  }
  if (!response.ok) throw await errorFromResponse(options.provider, response, options.model);
  return response;
}

/** Runs an async generator body, normalising mid-stream network failures and aborts. */
export async function* guardStream<T>(
  provider: ProviderId,
  source: AsyncGenerator<T, void, undefined>,
): AsyncGenerator<T, void, undefined> {
  try {
    yield* source;
  } catch (error) {
    throw errorFromFetchFailure(provider, error);
  }
}
