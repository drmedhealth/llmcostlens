// Pure helpers for scripts/fetch-vercel.mjs (kept separate so they are unit-tested).
// Vercel AI Gateway leaderboard export: no key, CC BY 4.0, no CORS (so build/refresh time only).
// Docs: https://vercel.com/docs/ai-gateway/leaderboards
import { z } from "zod";

export const VERCEL_EXPORT_URL = "https://vercel.com/api/ai/leaderboard-export";
export const VERCEL_EARLIEST = "2025-10-01";
export const VERCEL_DATASETS = ["labs", "models"];
export const VERCEL_METRICS = ["requests", "tokens", "spend"];
/** Days per request. The export defaults to 2 months, so we page in ~2-month ranges. */
export const PAGE_DAYS = 60;
export const VERCEL_NOTICE =
  '© 2026 Vercel. "AI Gateway Leaderboard Data" is licensed under CC BY 4.0. https://creativecommons.org/licenses/by/4.0/';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const VercelRow = z.object({
  date: z.string().regex(ISO),
  group: z.string().min(1),
  name: z.string().min(1),
  metric: z.string().min(1),
  modality: z.string().min(1),
  share_percent: z.number().finite().min(0).max(100.0001),
});

export const VercelResponse = z
  .object({
    dataset: z.string(),
    modality: z.string(),
    license: z.string().min(1),
    license_url: z.string().url(),
    rows: z.array(VercelRow),
  })
  .loose();

const DAY = 86_400_000;
export function isoDate(t) {
  return new Date(t).toISOString().slice(0, 10);
}
function parse(iso) {
  return Date.parse(`${iso}T00:00:00Z`);
}

/** Consecutive [from, to] ranges of at most `size` days covering `from`..`to` inclusive. */
export function pageRanges(from, to, size = PAGE_DAYS) {
  const out = [];
  let start = parse(from);
  const end = parse(to);
  while (start <= end) {
    const stop = Math.min(end, start + (size - 1) * DAY);
    out.push({ from: isoDate(start), to: isoDate(stop) });
    start = stop + DAY;
  }
  return out;
}

export function exportUrl(dataset, { from, to }) {
  return `${VERCEL_EXPORT_URL}?${new URLSearchParams({ dataset, modality: "text", format: "json", from, to })}`;
}

/**
 * Validates one page and returns compact rows: `{date, name, metric, share_percent}`. Rows with a
 * zero share and metrics we do not use are dropped; modality and group go to the meta block.
 */
export function parseVercelPage(body, dataset) {
  const parsed = VercelResponse.parse(body);
  if (parsed.dataset !== dataset)
    throw new Error(`Expected dataset ${dataset}, got ${parsed.dataset}`);
  const rows = parsed.rows
    .filter((r) => VERCEL_METRICS.includes(r.metric) && r.share_percent > 0)
    .map((r) => ({
      date: r.date,
      name: r.name,
      metric: r.metric,
      share_percent: Math.round(r.share_percent * 10_000) / 10_000,
    }));
  return { license: parsed.license, license_url: parsed.license_url, rows };
}

/** Merges pages: a later page replaces earlier rows for the same date; sorted for stable diffs. */
export function mergeVercelRows(pages) {
  const byDate = new Map();
  for (const page of pages) {
    const dates = new Set(page.map((r) => r.date));
    for (const d of dates) byDate.set(d, []);
    for (const r of page) byDate.get(r.date).push(r);
  }
  return [...byDate.keys()]
    .sort()
    .flatMap((d) =>
      byDate
        .get(d)
        .sort(
          (a, b) =>
            a.metric.localeCompare(b.metric) ||
            b.share_percent - a.share_percent ||
            a.name.localeCompare(b.name),
        ),
    );
}

/** Builds the committed snapshot with its meta block (licence and notice kept verbatim). */
export function vercelSnapshot({ dataset, rows, license, license_url, from, to, fetchedAt }) {
  const dates = rows.map((r) => r.date).sort();
  return {
    meta: {
      source: "Vercel AI Gateway leaderboard export",
      source_url: "https://vercel.com/ai-gateway/leaderboards",
      docs_url: "https://vercel.com/docs/ai-gateway/leaderboards",
      dataset,
      modality: "text",
      group: dataset === "labs" ? "lab" : "model",
      unit: "share_percent",
      license,
      license_url,
      notice: VERCEL_NOTICE,
      requested_from: from,
      requested_to: to,
      start_date: dates[0] ?? null,
      end_date: dates[dates.length - 1] ?? null,
    },
    fetched_at: fetchedAt,
    rows,
  };
}

/** True when rows or licence changed (timestamps ignored), so CI commits only real changes. */
export function vercelChanged(previous, next) {
  if (!previous) return true;
  return (
    JSON.stringify(previous.rows) !== JSON.stringify(next.rows) ||
    previous.meta?.license !== next.meta.license
  );
}
