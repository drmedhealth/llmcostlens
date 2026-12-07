import { z } from "zod";

import {
  COMPANY_ALIASES,
  canonicalCompanyId,
  companyLabel,
  isKnownCompany,
  prettifyPrefix,
} from "./companies";
import type { FetchLike } from "./openrouter";
import { IsoDateSchema } from "./schemas";

/**
 * Second source: the Vercel AI Gateway leaderboard export (CC BY 4.0, no key). It has no CORS
 * headers, so scripts/fetch-vercel.mjs fetches it at build/refresh time and the browser reads
 * the committed snapshots in public/data/. Values are percentage shares, never token counts.
 */

export const VERCEL_NOTICE =
  '© 2026 Vercel. "AI Gateway Leaderboard Data" is licensed under CC BY 4.0. https://creativecommons.org/licenses/by/4.0/';
export const VERCEL_LEADERBOARD_URL = "https://vercel.com/ai-gateway/leaderboards";
export const VERCEL_DOCS_URL = "https://vercel.com/docs/ai-gateway/leaderboards";
export const VERCEL_LABS_PATH = "/data/vercel-labs.json";
export const VERCEL_MODELS_PATH = "/data/vercel-models.json";

/** Shown next to every cross-source view. */
export const MARKETPLACE_CAVEAT =
  "Different marketplaces, different customers: OpenRouter and Vercel AI Gateway each see only their own traffic, so their shares are not two measurements of one market. Gaps show where the customer bases differ, not which source is right.";

export const VercelMetricSchema = z.enum(["requests", "tokens", "spend"]);
export type VercelMetric = z.infer<typeof VercelMetricSchema>;

export const VercelRowSchema = z.object({
  date: IsoDateSchema,
  name: z.string().min(1),
  metric: VercelMetricSchema,
  share_percent: z.number().finite().min(0).max(100.0001),
});
export type VercelRow = z.infer<typeof VercelRowSchema>;

export const VercelSnapshotSchema = z.object({
  meta: z
    .object({
      dataset: z.enum(["labs", "models"]),
      license: z.string().min(1),
      license_url: z.url(),
      notice: z.string().min(1),
      start_date: IsoDateSchema.nullable(),
      end_date: IsoDateSchema.nullable(),
    })
    .loose(),
  fetched_at: z.string().nullable(),
  rows: z.array(VercelRowSchema),
});
export type VercelSnapshot = z.infer<typeof VercelSnapshotSchema>;

/** Parses a committed snapshot; throws on a changed shape. */
export function parseVercelSnapshot(input: unknown): VercelSnapshot {
  return VercelSnapshotSchema.parse(input);
}

export async function loadVercel(
  path: string,
  fetchImpl: FetchLike = (i, init) => fetch(i, init),
): Promise<VercelSnapshot> {
  const response = await fetchImpl(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  const parsed = VercelSnapshotSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error(`${path} is not in the expected format.`);
  return withoutPartialDays(parsed.data);
}

/**
 * Drops rows dated on or after the UTC day the snapshot was fetched: that day was still in
 * progress, so its shares cover only part of a day.
 */
export function withoutPartialDays(snapshot: VercelSnapshot): VercelSnapshot {
  const cutoff = snapshot.fetched_at?.slice(0, 10);
  if (!cutoff || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) return snapshot;
  const rows = snapshot.rows.filter((r) => r.date < cutoff);
  if (rows.length === snapshot.rows.length) return snapshot;
  let end: string | null = null;
  for (const r of rows) if (end === null || r.date > end) end = r.date;
  return { ...snapshot, rows, meta: { ...snapshot.meta, end_date: end } };
}

/** The citation line for Vercel data, with the snapshot's own dates. */
export function vercelCitation(meta?: VercelSnapshot["meta"]): string {
  const range = meta?.start_date && meta.end_date ? `, ${meta.start_date} to ${meta.end_date}` : "";
  return `Source: Vercel AI Gateway leaderboards (vercel.com/ai-gateway/leaderboards)${range}. ${VERCEL_NOTICE}`;
}

// ---------- Name mapping ----------

/**
 * Vercel lab ids -> this app's company ids. Both sources resolve through the one shared table in
 * `companies.ts` (for example Vercel `bytedance` and OpenRouter `bytedance-seed` are both
 * ByteDance). Labs not in the table keep their id and are title-cased for display, the same way an
 * unknown OpenRouter prefix is handled, so a new lab appears without a code change.
 */
export const VERCEL_LAB_MAP: Readonly<Record<string, string>> = COMPANY_ALIASES;

/** Company id for a Vercel lab id. */
export function labCompanyId(lab: string): string {
  return canonicalCompanyId(lab);
}

/** Display label for a Vercel lab id (known companies use the app's label). */
export function labLabel(lab: string): string {
  const id = labCompanyId(lab);
  return isKnownCompany(id) ? companyLabel(id) : prettifyPrefix(id);
}

/**
 * Model display-name patterns -> company id, first match wins. Vercel names models by display
 * name ("Claude Opus 5.5", "GLM 5.3 Flash"), not by slug.
 */
export const VERCEL_MODEL_RULES: readonly [RegExp, string][] = [
  [/^claude\b/i, "anthropic"],
  [/^(gpt|o\d|codex|chatgpt)\b/i, "openai"],
  [/^(gemini|gemma|nano banana)\b/i, "google"],
  [/^grok\b/i, "x-ai"],
  [/^deepseek\b/i, "deepseek"],
  [/^(qwen|qwq)\b/i, "qwen"],
  [/^glm\b/i, "z-ai"],
  [/^kimi\b/i, "moonshotai"],
  [/^minimax\b/i, "minimax"],
  [/^(llama|muse)\b/i, "meta"],
  [/^(mistral|mixtral|codestral|devstral|magistral|ministral|pixtral)\b/i, "mistralai"],
  [/^nemotron\b/i, "nvidia"],
  [/^nova\b/i, "amazon"],
  [/^command\b/i, "cohere"],
  [/^mimo\b/i, "xiaomi"],
  [/^step\b/i, "stepfun"],
  [/^sonar\b/i, "perplexity"],
  [/^(doubao|seed)\b/i, "bytedance"],
  [/^hunyuan\b/i, "tencent"],
];

export interface MappedModel {
  name: string;
  companyId: string;
  company: string;
  /** False when the name matched no rule and was auto-labelled. */
  mapped: boolean;
}

/** Company for a Vercel model display name; unknown names are auto-labelled from their first word. */
export function mapVercelModel(name: string): MappedModel {
  const trimmed = name.trim();
  if (/^other$/i.test(trimmed))
    return { name: "Other", companyId: "other", company: companyLabel("other"), mapped: true };
  for (const [pattern, companyId] of VERCEL_MODEL_RULES) {
    if (pattern.test(trimmed))
      return { name: trimmed, companyId, company: companyLabel(companyId), mapped: true };
  }
  const first = canonicalCompanyId(trimmed.split(/\s+/)[0] ?? trimmed);
  const company = isKnownCompany(first) ? companyLabel(first) : prettifyPrefix(first);
  return { name: trimmed, companyId: first, company, mapped: false };
}

// ---------- Series ----------

export interface VercelSeries {
  dates: string[];
  /** Company id -> share (0..1) per date for the given metric. */
  byCompany: Map<string, number[]>;
  labels: Map<string, string>;
}

/**
 * Daily shares per company for one metric, aligned on every date in the snapshot. Several labs
 * mapping to one company (xai and spacexai) are summed. Missing rows are 0.
 */
export function companyShares(rows: readonly VercelRow[], metric: VercelMetric): VercelSeries {
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const index = new Map(dates.map((d, i) => [d, i]));
  const byCompany = new Map<string, number[]>();
  const labels = new Map<string, string>();
  for (const r of rows) {
    if (r.metric !== metric) continue;
    const id = labCompanyId(r.name);
    const d = index.get(r.date);
    if (d === undefined) continue;
    let arr = byCompany.get(id);
    if (!arr) {
      arr = new Array<number>(dates.length).fill(0);
      byCompany.set(id, arr);
      labels.set(id, labLabel(r.name));
    }
    arr[d] = (arr[d] ?? 0) + r.share_percent / 100;
  }
  return { dates, byCompany, labels };
}
