import { z } from "zod";

/**
 * Wire formats. Everything that crosses the network or comes out of `public/data/` is parsed
 * through these schemas first, so a changed upstream shape fails loudly instead of drawing a
 * wrong chart.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const IsoDateSchema = z.string().regex(ISO_DATE, "Expected YYYY-MM-DD");

/**
 * Token counts arrive as strings (they can exceed 2^53 in principle). We parse them to a
 * finite, non-negative Number: daily per-model totals are far below 2^53 (9 quadrillion), and
 * a value that is not a clean integer string is rejected rather than coerced.
 */
export const TokenCountSchema = z.union([z.string(), z.number()]).transform((value, ctx) => {
  const text = typeof value === "number" ? String(value) : value.trim();
  if (!/^\d+(\.0+)?$/.test(text)) {
    ctx.addIssue({ code: "custom", message: `Not a token count: ${text.slice(0, 32)}` });
    return z.NEVER;
  }
  const parsed = Number(BigInt(text.split(".")[0] ?? "0"));
  if (!Number.isFinite(parsed)) {
    ctx.addIssue({ code: "custom", message: "Token count out of range" });
    return z.NEVER;
  }
  return parsed;
});

export const RankingRowSchema = z.object({
  date: IsoDateSchema,
  model_permaslug: z.string().min(1),
  total_tokens: TokenCountSchema,
});
export type RankingRow = z.infer<typeof RankingRowSchema>;

export const RankingsMetaSchema = z
  .object({
    as_of: z.string().min(1),
    version: z.union([z.string(), z.number()]).optional(),
    start_date: IsoDateSchema.optional(),
    end_date: IsoDateSchema.optional(),
    /** Set only by scripts/generate-sample.mjs: synthetic, not real usage. */
    sample: z.boolean().optional(),
  })
  .loose();
export type RankingsMeta = z.infer<typeof RankingsMetaSchema>;

/** `GET /api/v1/datasets/rankings-daily` response. */
export const RankingsResponseSchema = z.object({
  data: z.array(RankingRowSchema),
  meta: RankingsMetaSchema,
});
export type RankingsResponse = z.infer<typeof RankingsResponseSchema>;

/** `public/data/rankings.json`: the API response plus when we fetched it. */
export const RankingsSnapshotSchema = RankingsResponseSchema.extend({
  fetched_at: z.string().nullable().optional(),
});
export type RankingsSnapshot = z.infer<typeof RankingsSnapshotSchema>;

const PriceSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((value) => {
    if (value == null || value === "") return null;
    const n = typeof value === "number" ? value : Number(value);
    // OpenRouter uses -1 for "variable/unknown" on router models.
    return Number.isFinite(n) && n >= 0 ? n : null;
  });

export const ModelSchema = z
  .object({
    id: z.string().min(1),
    canonical_slug: z.string().nullable().optional(),
    name: z.string().default(""),
    created: z.number().nullable().optional(),
    context_length: z.number().nullable().optional(),
    /** Set when OpenRouter has announced the model's retirement (YYYY-MM-DD or ISO time). */
    expiration_date: z.string().nullable().optional(),
    is_open_weight: z.boolean().nullable().optional(),
    architecture: z
      .object({ tokenizer: z.string().nullable().optional() })
      .loose()
      .nullable()
      .optional(),
    pricing: z
      .object({
        prompt: PriceSchema,
        completion: PriceSchema,
        input_cache_read: PriceSchema.optional(),
        input_cache_write: PriceSchema.optional(),
      })
      .loose()
      .nullable()
      .optional(),
  })
  .loose();
export type OpenRouterModel = z.infer<typeof ModelSchema>;

/** `GET /api/v1/models` response (only the fields we use are validated). */
export const ModelsResponseSchema = z.object({ data: z.array(ModelSchema) }).loose();

/**
 * Compact model record, held in memory and sessionStorage only. The catalogue is looked up live
 * from OpenRouter and never redistributed with the site.
 */
export const ModelRecordSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  created: z.number().nullable(),
  context: z.number().nullable(),
  prompt: z.number().nullable(),
  completion: z.number().nullable(),
  tokenizer: z.string().nullable(),
  open: z.boolean().nullable(),
  /** Announced retirement date (YYYY-MM-DD), if any. Optional so older session caches parse. */
  expires: z.string().nullable().optional(),
  /** Price per cached input token read, and written, when the model supports prompt caching. */
  cacheRead: z.number().nullable().optional(),
  cacheWrite: z.number().nullable().optional(),
});
export type ModelRecord = z.infer<typeof ModelRecordSchema>;

/** "2026-12-31T00:00:00Z" or "2026-12-31" -> "2026-12-31"; anything unparseable -> null. */
export function toIsoDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}

/** Trims an API model to the compact record (same mapping the fetch script uses). */
export function toModelRecord(model: OpenRouterModel): ModelRecord {
  return {
    id: model.id,
    slug: model.canonical_slug || model.id,
    name: model.name,
    created: typeof model.created === "number" ? model.created : null,
    context: typeof model.context_length === "number" ? model.context_length : null,
    prompt: model.pricing?.prompt ?? null,
    completion: model.pricing?.completion ?? null,
    tokenizer: model.architecture?.tokenizer ?? null,
    open: typeof model.is_open_weight === "boolean" ? model.is_open_weight : null,
    expires: toIsoDay(model.expiration_date),
    cacheRead: model.pricing?.input_cache_read ?? null,
    cacheWrite: model.pricing?.input_cache_write ?? null,
  };
}
