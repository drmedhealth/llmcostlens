import { describe, expect, it } from "vitest";

import { groupSeries } from "@/lib/analytics/series";
import { buildDataset } from "@/lib/data/normalize";
import type { RankingRow } from "@/lib/data/schemas";

import { anomalyLog } from "./derive";

/** 60 days: a/steady always in the top 50; a/leaver drops out of it on day 45 (S4). */
function data() {
  const dates = Array.from({ length: 60 }, (_, i) =>
    new Date(Date.UTC(2026, 8, 1) + i * 86_400_000).toISOString().slice(0, 10),
  );
  const rows: RankingRow[] = [];
  dates.forEach((date, d) => {
    rows.push({ date, model_permaslug: "a/steady", total_tokens: 1000 + (d % 2) * 50 });
    if (d < 45) rows.push({ date, model_permaslug: "a/leaver", total_tokens: 400 + (d % 3) * 20 });
  });
  return buildDataset({ rows, meta: { as_of: "t" }, models: [], now: Date.UTC(2026, 11, 1) });
}

describe("anomaly log with top-50 censoring (S4)", () => {
  const ds = data();
  const w = { start: 0, end: ds.dates.length - 1 };

  it("a model leaving the top 50 is its own event, not a drop anomaly", () => {
    const log = anomalyLog(ds, w, groupSeries(ds, "model"), "model");
    const leaver = log.filter((a) => a.key === "a/leaver");
    expect(leaver.map((a) => a.kind)).toEqual(["left-top-50"]);
    expect(leaver[0]?.date).toBe(ds.dates[45]);
    expect(leaver[0]?.z).toBeNull();
    expect(log.some((a) => a.kind === "drop")).toBe(false);
  });

  it("a company drop on a day a member left the top 50 names that model", () => {
    const log = anomalyLog(ds, w, groupSeries(ds, "company"), "company");
    const onExit = log.find((a) => a.kind === "drop" && a.date === ds.dates[45]);
    expect(onExit?.note).toBe("Leaver left the top 50 that day");
    // Later drop days (the window still remembers the higher level) carry no exit note.
    for (const a of log.filter((x) => x.date > (ds.dates[45] ?? ""))) expect(a.note).toBeNull();
  });
});
