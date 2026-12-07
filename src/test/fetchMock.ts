import { vi } from "vitest";

import type { FetchLike } from "@/lib/ai/types";

export interface RecordedRequest {
  url: string;
  init: RequestInit | undefined;
  body: unknown;
}

/** Builds a fetch mock that replays queued responses and records requests. */
export function createFetchMock(responses: (Response | Error)[]) {
  const requests: RecordedRequest[] = [];
  const fetchImpl = vi.fn<FetchLike>(async (url, init) => {
    requests.push({
      url,
      init,
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error(`Unexpected request to ${url}`);
    if (next instanceof Error) throw next;
    return next;
  });
  return { fetchImpl, requests };
}

export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

/** A streaming body from text chunks (SSE or NDJSON). */
export function streamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

export async function collect(gen: AsyncGenerator<string, void, undefined>): Promise<string> {
  let text = "";
  for await (const chunk of gen) text += chunk;
  return text;
}
