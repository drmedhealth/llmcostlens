import { describe, expect, it } from "vitest";

import { streamResponse } from "@/test/fetchMock";

import { readNDJSON, readSSE } from "./stream";

describe("stream readers", () => {
  it("reassembles SSE data lines split across chunks", async () => {
    const response = streamResponse(['data: {"a":', "1}\n\n: keep-alive\ndata: [DONE]\n"]);
    const out: string[] = [];
    for await (const data of readSSE(response)) out.push(data);
    expect(out).toEqual(['{"a":1}', "[DONE]"]);
  });

  it("parses NDJSON including a final line without newline", async () => {
    const response = streamResponse(['{"n":1}\n{"n"', ":2}"]);
    const out: unknown[] = [];
    for await (const obj of readNDJSON(response)) out.push(obj);
    expect(out).toEqual([{ n: 1 }, { n: 2 }]);
  });
});
