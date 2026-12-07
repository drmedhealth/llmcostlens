/** Reads a fetch body line by line. */
export async function* readLines(response: Response): AsyncGenerator<string, void, undefined> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        yield buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.length > 0) yield buffer;
  } finally {
    reader.releaseLock();
  }
}

/** Yields the `data:` payloads of a Server-Sent Events stream. */
export async function* readSSE(response: Response): AsyncGenerator<string, void, undefined> {
  for await (const line of readLines(response)) {
    if (line.startsWith("data:")) yield line.slice(5).trimStart();
  }
}

/** Yields parsed objects from a newline-delimited JSON stream. */
export async function* readNDJSON(response: Response): AsyncGenerator<unknown, void, undefined> {
  for await (const line of readLines(response)) {
    const trimmed = line.trim();
    if (trimmed.length > 0) yield JSON.parse(trimmed) as unknown;
  }
}
