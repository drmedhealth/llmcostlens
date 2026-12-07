import type { FetchLike } from "./openrouter";
import { RankingsSnapshotSchema, type RankingsSnapshot } from "./schemas";

export const RANKINGS_SNAPSHOT_PATH = "/data/rankings.json";

/** The CC BY 4.0 rankings snapshot shipped with the site (refreshed daily by the workflow). */
export async function loadSnapshot(
  fetchImpl: FetchLike = (i, init) => fetch(i, init),
): Promise<RankingsSnapshot> {
  const response = await fetchImpl(RANKINGS_SNAPSHOT_PATH, { cache: "no-cache" });
  if (!response.ok)
    throw new Error(`Could not load ${RANKINGS_SNAPSHOT_PATH} (${response.status}).`);
  const parsed = RankingsSnapshotSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error(`${RANKINGS_SNAPSHOT_PATH} is not in the expected format.`);
  return parsed.data;
}
