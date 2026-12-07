import { beforeEach, describe, expect, it } from "vitest";

import {
  MODELS_SESSION_KEY,
  MODELS_TTL_MS,
  loadModels,
  openRouterModelUrl,
  readCachedModels,
  resetModelsMemory,
} from "./modelsCache";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

const body = {
  data: [{ id: "x/y", name: "X: Y", pricing: { prompt: "0.000001", completion: "0.000002" } }],
};

describe("models cache", () => {
  beforeEach(() => resetModelsMemory());

  it("fetches once, then serves from session storage until the TTL", async () => {
    const storage = memoryStorage();
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return new Response(JSON.stringify(body), { status: 200 });
    };
    await loadModels({ storage, fetchImpl, now: 1000 });
    expect(storage.map.has(MODELS_SESSION_KEY)).toBe(true);
    resetModelsMemory();
    const again = await loadModels({ storage, fetchImpl, now: 2000 });
    expect(calls).toBe(1);
    expect(again[0]?.prompt).toBe(0.000001);
    resetModelsMemory();
    expect(readCachedModels(storage, 1000 + MODELS_TTL_MS)).toBeNull();
  });

  it("throws on failure so the UI can say pricing is unavailable", async () => {
    await expect(
      loadModels({ storage: null, fetchImpl: async () => new Response("down", { status: 503 }) }),
    ).rejects.toThrow();
  });

  it("links each model to OpenRouter", () => {
    expect(openRouterModelUrl("anthropic/claude-x:free")).toBe(
      "https://openrouter.ai/anthropic/claude-x",
    );
  });
});
