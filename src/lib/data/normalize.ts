import { OTHER_COMPANY, canonicalCompanyId, companyLabel } from "./companies";
import type { ModelRecord, RankingRow, RankingsMeta } from "./schemas";

/**
 * Turns raw OpenRouter rows into an aligned, analysable dataset: one dense daily series per
 * model, plus company and family labels. Nothing here hardcodes the current model list: a new
 * slug from a new company still gets a company (auto-labelled from its prefix), a name and a
 * family, so new models appear automatically.
 */

export const OTHER_SLUG = "other";
export { OTHER_COMPANY, companyLabel, prettifyPrefix } from "./companies";

/** Company id from a slug: "anthropic/claude-opus-5.5-20260921" -> "anthropic". */
export function companyIdOf(slug: string): string {
  if (slug === OTHER_SLUG) return OTHER_COMPANY;
  const prefix = (slug.split("/")[0] ?? slug).replace(/^~/, "").toLowerCase();
  if (!prefix || prefix === slug.toLowerCase()) return slug.includes("/") ? prefix : "unknown";
  return canonicalCompanyId(prefix);
}

const VARIANT_SUFFIX = /:[a-z0-9-]+$/i;
/**
 * Trailing release-date stamps that mark snapshots of one model: ISO `-2025-04-14` (OpenAI),
 * compact `-20250414`, or a valid month-day `-0414`. Four digits that are not a month-day
 * (`-2501`, `-2409`: Mistral's year-month releases, `-2507`: a Qwen re-release) are kept,
 * because they name different releases, not snapshots.
 */
const DATE_SUFFIX =
  /-(?:20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|20\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))$/;

/** Base key for "merge variants": drops `:free`/`:batch` and a trailing date stamp. */
export function baseSlug(slug: string): string {
  return slug.replace(VARIANT_SUFFIX, "").replace(DATE_SUFFIX, "");
}

/** "Anthropic: Claude Opus 5.5" -> "Claude Opus 5.5". */
export function stripCompanyPrefix(name: string): string {
  const index = name.indexOf(": ");
  return index > 0 && index < 40 ? name.slice(index + 2).trim() : name.trim();
}

/** Fallback when a slug is not in the models list: "x/foo-bar-2.5-20260101" -> "Foo Bar 2.5". */
export function prettifySlug(slug: string): string {
  const tail = baseSlug(slug).split("/").pop() ?? slug;
  return tail
    .split("-")
    .filter(Boolean)
    .map(
      (part) =>
        SLUG_WORDS[part.toLowerCase()] ??
        (/^[a-z]/.test(part) ? part[0]?.toUpperCase() + part.slice(1) : part),
    )
    .join(" ");
}

/** Casing for common slug words, used when the live catalogue is unavailable. */
const SLUG_WORDS: Readonly<Record<string, string>> = {
  gpt: "GPT",
  oss: "OSS",
  glm: "GLM",
  deepseek: "DeepSeek",
  minimax: "MiniMax",
  it: "IT",
  vl: "VL",
  ai: "AI",
};

/** Drops release-date tokens so merged variants read cleanly: "V4 Pro 0813" -> "V4 Pro". */
export function stripDateTokens(name: string): string {
  return name
    .replace(/\s*\((?:\d{4}|\d{2}-\d{4}|\d{4}-\d{2}-\d{2})\)\s*/g, " ")
    .replace(/\s+(?:\d{4}-\d{2}-\d{2}|0\d{3}|1[0-2]\d{2}|2[5-9]\d{2})\b/g, "")
    .replace(/\s+\(batch\)|\s+\(free\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

interface FamilyRule {
  pattern: RegExp;
  label: (match: RegExpMatchArray) => string;
}

const cap = (text: string | undefined): string =>
  text ? text[0]?.toUpperCase() + text.slice(1).toLowerCase() : "";

/**
 * Family rules run against "<slug> <display name>". Order matters: the first match wins.
 * Each rule is covered by tests; add a rule (and a test) when a new line appears.
 */
export const FAMILY_RULES: readonly FamilyRule[] = [
  {
    pattern: /\bclaude\b[^/]*?\b(fable|mythos|opus|sonnet|haiku)\b/i,
    label: (m) => `Claude ${cap(m[1])}`,
  },
  {
    pattern: /\bgpt-(\d+)(?:\.\d+)?[- ](sol|astra|luna|terra)\b/i,
    label: (m) => `GPT-${m[1]} ${cap(m[2])}`,
  },
  { pattern: /\bgpt-oss\b/i, label: () => "GPT-OSS" },
  { pattern: /\bgpt-(\d+)/i, label: (m) => `GPT-${m[1]}` },
  { pattern: /^openai\/o\d/i, label: () => "OpenAI o-series" },
  {
    pattern: /\bgemini[- ](\d+)(?:\.\d+)?[- ](neon|carbon|argon|hydrogen)\b/i,
    label: (m) => `Gemini ${m[1]} ${cap(m[2])}`,
  },
  { pattern: /\bgemini[- ]omni\b/i, label: () => "Gemini Omni" },
  { pattern: /\bnano[- ]banana\b/i, label: () => "Nano Banana" },
  {
    pattern: /\bgemini[- ](\d+)(?:\.\d+)?[- ](pro|flash)\b/i,
    label: (m) => `Gemini ${m[1]} ${cap(m[2])}`,
  },
  { pattern: /\bgemma[- ]?(\d+)/i, label: (m) => `Gemma ${m[1]}` },
  { pattern: /\bgrok[- ](\d+)/i, label: (m) => `Grok ${m[1]}` },
  { pattern: /\bdeepseek[- ](?:chat[- ])?v(\d+)/i, label: (m) => `DeepSeek V${m[1]}` },
  { pattern: /\bdeepseek\b.*?\br\d+\b/i, label: () => "DeepSeek R" },
  { pattern: /\bqwen[- ]?(\d+)/i, label: (m) => `Qwen${m[1]}` },
  { pattern: /\bglm[- ]?(\d+)/i, label: (m) => `GLM-${m[1]}` },
  { pattern: /\bkimi[- ]k(\d+)/i, label: (m) => `Kimi K${m[1]}` },
  { pattern: /\bminimax[- ]m(\d+)/i, label: (m) => `MiniMax M${m[1]}` },
  { pattern: /\bllama[- ]?(\d+)/i, label: (m) => `Llama ${m[1]}` },
  { pattern: /\bmuse[- ](\w+)/i, label: (m) => `Muse ${cap(m[1])}` },
  {
    pattern: /\b(mistral|mixtral|codestral|devstral|magistral|ministral|pixtral|voxtral)\b/i,
    label: (m) => cap(m[1]),
  },
  { pattern: /\bnemotron\b/i, label: () => "Nemotron" },
  { pattern: /\bnova\b/i, label: () => "Nova" },
  { pattern: /\bcommand\b/i, label: () => "Command" },
  { pattern: /\bmimo\b/i, label: () => "MiMo" },
];

/** Family from slug + display name; falls back to the name's leading words before a version. */
export function familyOf(slug: string, displayName: string): string {
  if (slug === OTHER_SLUG) return "All other models";
  const haystack = `${slug} ${displayName}`;
  for (const rule of FAMILY_RULES) {
    const match = haystack.match(rule.pattern);
    if (match) return rule.label(match);
  }
  const words: string[] = [];
  for (const word of displayName.split(/\s+/)) {
    if (/\d/.test(word)) break;
    words.push(word);
  }
  if (words.length > 0) return words.slice(0, 2).join(" ");
  return displayName.split(/[-\d]/)[0]?.trim() || displayName;
}

export interface ModelInfo {
  /** Series key: the permaslug, or the base slug when variants are merged. */
  key: string;
  /** All permaslugs folded into this key. */
  slugs: string[];
  companyId: string;
  company: string;
  family: string;
  name: string;
  /** Launch time (ms) from the models list `created`, when known. */
  createdMs: number | null;
  contextLength: number | null;
  /** USD per token. */
  promptPrice: number | null;
  completionPrice: number | null;
  tokenizer: string | null;
  openWeight: boolean | null;
  /** Announced retirement date from the live catalogue (YYYY-MM-DD), if any. */
  expiresOn: string | null;
  /** In OpenRouter's live catalogue: true/false once the catalogue loaded, null before. */
  inCatalogue: boolean | null;
  isOther: boolean;
}

/**
 * The current UTC day, still in progress. It is split off the dataset so that no statistic
 * (DoD, WoW, anomalies, lifecycle, forecasts, growth, changepoints) ever reads a partial day;
 * charts may show it only as a marked "provisional, day in progress" point.
 */
export interface ProvisionalDay {
  date: string;
  /** Tokens so far today, including the `other` row. */
  total: number;
  /** Tokens so far today per model, aligned with `Dataset.models`. */
  series: number[];
}

export interface Dataset {
  meta: RankingsMeta;
  fetchedAt: string | null;
  /** Complete UTC days only, ascending. The day in progress is in `provisional`. */
  dates: string[];
  models: ModelInfo[];
  /**
   * series[i][d] = tokens of models[i] on dates[d]. 0 means "not in that day's top 50": the
   * value is censored (unknown, below the cut-off), not a real zero. See `censored()`.
   */
  series: number[][];
  /** Total tokens per day, including the `other` row. */
  totals: number[];
  mergeVariants: boolean;
  /** Today's UTC date when the dataset was built (YYYY-MM-DD). */
  today: string;
  provisional: ProvisionalDay | null;
}

/** UTC calendar day of an epoch time. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * A per-model series with top-50 dropouts as gaps: 0 (outside the daily top 50, so unknown)
 * becomes null, which charts draw as a break and statistics skip.
 */
export function censored(values: readonly number[]): (number | null)[] {
  return values.map((v) => (v > 0 ? v : null));
}

/** Index of model records by canonical slug, preferring the plain (no `:variant`) id. */
export function indexModels(records: readonly ModelRecord[]): Map<string, ModelRecord> {
  const bySlug = new Map<string, ModelRecord>();
  for (const record of records) {
    for (const key of [record.slug, record.id]) {
      const existing = bySlug.get(key);
      const plain = !record.id.includes(":");
      if (!existing || (plain && existing.id.includes(":"))) bySlug.set(key, record);
    }
  }
  return bySlug;
}

function lookup(index: Map<string, ModelRecord>, slug: string): ModelRecord | undefined {
  return index.get(slug) ?? index.get(slug.replace(VARIANT_SUFFIX, ""));
}

export function describeModel(
  slug: string,
  index: Map<string, ModelRecord>,
  mergeVariants: boolean,
): Omit<ModelInfo, "slugs"> {
  const isOther = slug === OTHER_SLUG;
  const record = isOther ? undefined : lookup(index, slug);
  const key = mergeVariants && !isOther ? baseSlug(slug) : slug;
  const companyId = companyIdOf(slug);
  let name = isOther ? "All other models" : record ? stripCompanyPrefix(record.name) : "";
  if (!name) name = prettifySlug(slug);
  if (mergeVariants) name = stripDateTokens(name);
  const variant = slug.match(VARIANT_SUFFIX)?.[0]?.slice(1);
  if (!mergeVariants && variant && !name.toLowerCase().includes(variant))
    name = `${name} (${variant})`;
  return {
    key,
    companyId,
    company: companyLabel(companyId),
    family: familyOf(slug, name),
    name,
    createdMs: record?.created != null ? record.created * 1000 : null,
    contextLength: record?.context ?? null,
    promptPrice: record?.prompt ?? null,
    completionPrice: record?.completion ?? null,
    tokenizer: record?.tokenizer ?? null,
    openWeight: record?.open ?? null,
    expiresOn: record?.expires ?? null,
    inCatalogue: isOther || index.size === 0 ? null : Boolean(record),
    isOther,
  };
}

/** Every date from first to last inclusive, so gaps become explicit zero days. */
export function dateRange(first: string, last: string): string[] {
  const out: string[] = [];
  let t = Date.parse(`${first}T00:00:00Z`);
  const end = Date.parse(`${last}T00:00:00Z`);
  while (t <= end && out.length < 4000) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86_400_000;
  }
  return out;
}

export function buildDataset(input: {
  rows: readonly RankingRow[];
  meta: RankingsMeta;
  models: readonly ModelRecord[];
  fetchedAt?: string | null;
  mergeVariants?: boolean;
  /** Clock for "today" (epoch ms, default now): rows dated today or later are provisional. */
  now?: number;
}): Dataset {
  const mergeVariants = input.mergeVariants ?? false;
  const index = indexModels(input.models);
  const today = utcDay(input.now ?? Date.now());
  const valid = input.rows.filter((row) => Number.isFinite(row.total_tokens));
  const rows = valid.filter((row) => row.date < today);
  const partial = valid.filter((row) => row.date >= today);
  if (rows.length === 0) {
    return {
      meta: input.meta,
      fetchedAt: input.fetchedAt ?? null,
      dates: [],
      models: [],
      series: [],
      totals: [],
      mergeVariants,
      today,
      provisional: null,
    };
  }
  let first = rows[0]?.date ?? "";
  let last = first;
  for (const row of rows) {
    if (row.date < first) first = row.date;
    if (row.date > last) last = row.date;
  }
  const dates = dateRange(first, last);
  const dayIndex = new Map(dates.map((d, i) => [d, i]));

  const infos = new Map<string, ModelInfo>();
  const seriesByKey = new Map<string, number[]>();
  const totals = new Array<number>(dates.length).fill(0);

  for (const row of rows) {
    const day = dayIndex.get(row.date);
    if (day === undefined) continue;
    const described = describeModel(row.model_permaslug, index, mergeVariants);
    let info = infos.get(described.key);
    if (!info) {
      info = { ...described, slugs: [] };
      infos.set(described.key, info);
      seriesByKey.set(described.key, new Array<number>(dates.length).fill(0));
    } else if (
      described.createdMs != null &&
      (info.createdMs == null || described.createdMs < info.createdMs)
    ) {
      // A merged key launches when its earliest variant did.
      info.createdMs = described.createdMs;
    }
    if (info.slugs.length > 0 && described.inCatalogue) {
      // A merged key is retiring only when every catalogued variant is (latest date wins).
      info.expiresOn = !info.inCatalogue
        ? described.expiresOn
        : info.expiresOn && described.expiresOn
          ? info.expiresOn > described.expiresOn
            ? info.expiresOn
            : described.expiresOn
          : null;
      info.inCatalogue = true;
    }
    if (!info.slugs.includes(row.model_permaslug)) info.slugs.push(row.model_permaslug);
    const series = seriesByKey.get(described.key);
    if (series) series[day] = (series[day] ?? 0) + row.total_tokens;
    totals[day] = (totals[day] ?? 0) + row.total_tokens;
  }

  const models = [...infos.values()];
  return {
    meta: input.meta,
    fetchedAt: input.fetchedAt ?? null,
    dates,
    models,
    series: models.map((m) => seriesByKey.get(m.key) ?? []),
    totals,
    mergeVariants,
    today,
    provisional: provisionalDay(partial, models, index, mergeVariants, today),
  };
}

/** Today's partial rows, aggregated onto the dataset's model keys (new keys are left out). */
function provisionalDay(
  rows: readonly RankingRow[],
  models: readonly ModelInfo[],
  index: Map<string, ModelRecord>,
  mergeVariants: boolean,
  today: string,
): ProvisionalDay | null {
  // Only today itself: a row dated after today comes from a skewed clock and is dropped.
  const todays = rows.filter((row) => row.date === today);
  if (todays.length === 0) return null;
  const position = new Map(models.map((m, i) => [m.key, i]));
  const series = new Array<number>(models.length).fill(0);
  let total = 0;
  for (const row of todays) {
    total += row.total_tokens;
    const i = position.get(describeModel(row.model_permaslug, index, mergeVariants).key);
    if (i !== undefined) series[i] = (series[i] ?? 0) + row.total_tokens;
  }
  return { date: today, total, series };
}
