import { z } from "zod";

import { fetchModels, type FetchLike } from "./openrouter";
import { ModelRecordSchema, type ModelRecord } from "./schemas";

/**
 * OpenRouter's model catalogue (names, launch dates, context, list prices) is looked up live
 * from its public API in the browser and kept only in memory and sessionStorage. It is never
 * stored in the repository or redistributed with the site.
 */
export const MODELS_SESSION_KEY = "llmcostlens.models.v1";
export const MODELS_TTL_MS = 6 * 60 * 60 * 1000;

const CachedSchema = z.object({ at: z.number(), data: z.array(ModelRecordSchema) });

export interface SessionLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

let memory: { at: number; data: ModelRecord[] } | null = null;

export function readCachedModels(
  storage: SessionLike | null,
  now = Date.now(),
): ModelRecord[] | null {
  if (memory && now - memory.at < MODELS_TTL_MS) return memory.data;
  if (!storage) return null;
  try {
    const raw = storage.getItem(MODELS_SESSION_KEY);
    if (!raw) return null;
    const parsed = CachedSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || now - parsed.data.at >= MODELS_TTL_MS) return null;
    memory = parsed.data;
    return parsed.data.data;
  } catch {
    return null;
  }
}

export function writeCachedModels(
  storage: SessionLike | null,
  data: ModelRecord[],
  now = Date.now(),
): void {
  memory = { at: now, data };
  try {
    storage?.setItem(MODELS_SESSION_KEY, JSON.stringify(memory));
  } catch {
    // Quota or privacy mode: the in-memory copy is enough.
  }
}

/** Clears the in-memory copy (tests and "retry"). */
export function resetModelsMemory(): void {
  memory = null;
}

/** Cached catalogue if fresh, else a live fetch (which then fills the cache). */
export async function loadModels(options: {
  storage: SessionLike | null;
  fetchImpl?: FetchLike;
  force?: boolean;
  now?: number;
}): Promise<ModelRecord[]> {
  const now = options.now ?? Date.now();
  if (!options.force) {
    const cached = readCachedModels(options.storage, now);
    if (cached) return cached;
  }
  const data = await fetchModels({ fetchImpl: options.fetchImpl });
  if (data.length === 0) throw new Error("OpenRouter returned an empty model list.");
  writeCachedModels(options.storage, data, now);
  return data;
}

/** Link to a model's page on OpenRouter (attribution for names and prices). */
export function openRouterModelUrl(slug: string): string {
  return `https://openrouter.ai/${slug.split(":")[0] ?? slug}`;
}
