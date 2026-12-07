import { describe, expect, it } from "vitest";

import {
  VERCEL_NOTICE,
  exportUrl,
  mergeVercelRows,
  pageRanges,
  parseVercelPage,
  vercelChanged,
  vercelSnapshot,
} from "./vercel.mjs";

const page = (rows, dataset = "labs") => ({
  dataset,
  modality: "text",
  license: "CC-BY-4.0",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  rows,
});
const r = (date, name, metric, share_percent) => ({
  date,
  group: "lab",
  name,
  metric,
  modality: "text",
  share_percent,
});

describe("vercel export helpers", () => {
  it("pages the range in 60-day chunks with no gaps or overlaps", () => {
    const ranges = pageRanges("2025-10-01", "2026-01-05");
    expect(ranges).toEqual([
      { from: "2025-10-01", to: "2025-11-29" },
      { from: "2025-11-30", to: "2026-01-05" },
    ]);
    expect(pageRanges("2026-01-01", "2026-01-01")).toEqual([
      { from: "2026-01-01", to: "2026-01-01" },
    ]);
  });

  it("builds the documented URL", () => {
    expect(exportUrl("labs", { from: "2025-10-01", to: "2025-11-29" })).toBe(
      "https://vercel.com/api/ai/leaderboard-export?dataset=labs&modality=text&format=json&from=2025-10-01&to=2025-11-29",
    );
  });

  it("validates, drops zero shares and unused metrics, and keeps the licence", () => {
    const out = parseVercelPage(
      page([
        r("2026-01-01", "google", "tokens", 50.123456),
        r("2026-01-01", "cohere", "tokens", 0),
        r("2026-01-01", "google", "imageCount", 10),
      ]),
      "labs",
    );
    expect(out.license).toBe("CC-BY-4.0");
    expect(out.rows).toEqual([
      { date: "2026-01-01", name: "google", metric: "tokens", share_percent: 50.1235 },
    ]);
    expect(() => parseVercelPage(page([r("bad", "g", "tokens", 1)]), "labs")).toThrow();
    expect(() => parseVercelPage(page([], "models"), "labs")).toThrow("Expected dataset labs");
    expect(() => parseVercelPage({ ...page([]), license: "" }, "labs")).toThrow();
  });

  it("merges pages, later pages winning per date, sorted stably", () => {
    const a = [{ date: "2026-01-02", name: "x", metric: "tokens", share_percent: 1 }];
    const b = [
      { date: "2026-01-02", name: "y", metric: "tokens", share_percent: 2 },
      { date: "2026-01-01", name: "x", metric: "tokens", share_percent: 3 },
    ];
    expect(mergeVercelRows([a, b]).map((x) => `${x.date}:${x.name}`)).toEqual([
      "2026-01-01:x",
      "2026-01-02:y",
    ]);
  });

  it("writes a meta block with the notice and detects real changes only", () => {
    const rows = [{ date: "2026-01-01", name: "x", metric: "tokens", share_percent: 1 }];
    const snap = vercelSnapshot({
      dataset: "labs",
      rows,
      license: "CC-BY-4.0",
      license_url: "https://creativecommons.org/licenses/by/4.0/",
      from: "2025-10-01",
      to: "2026-01-01",
      fetchedAt: "t1",
    });
    expect(snap.meta.notice).toBe(VERCEL_NOTICE);
    expect(snap.meta.start_date).toBe("2026-01-01");
    expect(snap.fetched_at).toBe("t1");
    expect(vercelChanged(null, snap)).toBe(true);
    expect(vercelChanged(snap, { ...snap, fetched_at: "t2" })).toBe(false);
    expect(vercelChanged(snap, { ...snap, rows: [] })).toBe(true);
  });
});
