import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { RankingsSnapshotSchema } from "./schemas";
import { loadSnapshot } from "./snapshot";

/**
 * Validates the committed rankings snapshot with the same schema the browser uses. The daily
 * refresh workflow runs this file before committing new data.
 */
describe("committed rankings snapshot", () => {
  const raw: unknown = JSON.parse(
    readFileSync(join(process.cwd(), "public/data/rankings.json"), "utf8"),
  );

  it("parses with the browser's schema and keeps its meta block", async () => {
    const snap = await loadSnapshot(async () => new Response(JSON.stringify(raw)));
    expect(RankingsSnapshotSchema.safeParse(snap).success).toBe(true);
    expect(snap.data.length).toBeGreaterThan(100);
    expect(snap.meta.as_of).toBeTruthy();
  });

  it("holds complete UTC days only (nothing on or after the day it was fetched)", async () => {
    const snap = await loadSnapshot(async () => new Response(JSON.stringify(raw)));
    const fetchedDay = snap.fetched_at?.slice(0, 10);
    if (fetchedDay) for (const row of snap.data) expect(row.date < fetchedDay).toBe(true);
    if (snap.meta.end_date)
      for (const row of snap.data) expect(row.date <= (snap.meta.end_date ?? "")).toBe(true);
  });
});
