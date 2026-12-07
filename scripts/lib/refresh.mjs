// Pure helpers for scripts/fetch-data.mjs (kept separate so they are unit-tested).
import { z } from "zod";

export const OPENROUTER_API = "https://openrouter.ai/api/v1";
export const MAX_SPAN_DAYS = 366;
export const DATASET_START = "2025-01-01";

const TokenCount = z.union([z.string(), z.number()]).transform((value, ctx) => {
  const text = String(value).trim();
  if (!/^\d+(\.0+)?$/.test(text)) {
    ctx.addIssue({ code: "custom", message: `Not a token count: ${text.slice(0, 32)}` });
    return z.NEVER;
  }
  return Number(BigInt(text.split(".")[0]));
});

export const RankingsResponse = z.object({
  data: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      model_permaslug: z.string().min(1),
      total_tokens: TokenCount,
    }),
  ),
  meta: z.object({ as_of: z.string().min(1) }).loose(),
});

/** Parses a rankings body; keeps the original `meta` block (licence requirement). */
export function parseRankings(body) {
  const parsed = RankingsResponse.parse(body);
  return {
    data: parsed.data
      .map((r) => ({
        date: r.date,
        model_permaslug: r.model_permaslug,
        total_tokens: String(r.total_tokens),
      }))
      .sort(
        (a, b) => a.date.localeCompare(b.date) || Number(b.total_tokens) - Number(a.total_tokens),
      ),
    meta: parsed.meta,
  };
}

const DAY = 86_400_000;
export function isoDate(t) {
  return new Date(t).toISOString().slice(0, 10);
}

/** Last `MAX_SPAN_DAYS` days ending today (UTC), clamped to the dataset start. */
export function rankingsWindow(now = Date.now()) {
  const end = isoDate(now);
  const start = isoDate(now - (MAX_SPAN_DAYS - 1) * DAY);
  return { start: start < DATASET_START ? DATASET_START : start, end };
}

export function rankingsUrl({ start, end }) {
  return `${OPENROUTER_API}/datasets/rankings-daily?${new URLSearchParams({ start_date: start, end_date: end })}`;
}

/** True when two snapshots differ in content (timestamps ignored), so CI commits only real changes. */
export function contentChanged(previous, next, field = "data") {
  if (!previous) return true;
  return (
    JSON.stringify(previous[field]) !== JSON.stringify(next[field]) ||
    JSON.stringify(previous.meta ?? null) !== JSON.stringify(next.meta ?? null)
  );
}
