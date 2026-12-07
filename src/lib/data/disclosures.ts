import { z } from "zod";

import raw from "@/data/disclosures.json";

/**
 * Official token disclosures (company statements, earnings calls, keynotes) and, kept apart,
 * analyst estimates. They are a different measurement from the OpenRouter series and are never
 * merged into it: every entry carries its own scope, and the UI shows only `verified: true`
 * entries. `share_percent` values are percentages, not tokens, and are shown separately.
 */
export const DisclosurePeriodSchema = z.enum([
  "per_month",
  "per_week",
  "per_day",
  "per_minute",
  "per_quarter",
  "per_year",
  "cumulative",
  "share_percent",
]);
export type DisclosurePeriod = z.infer<typeof DisclosurePeriodSchema>;

export const DisclosureScopeSchema = z.enum([
  "all_surfaces",
  "api_only",
  "single_gateway",
  "consumer_app",
  "unknown",
]);
export type DisclosureScope = z.infer<typeof DisclosureScopeSchema>;

export const DisclosureKindSchema = z.enum(["official", "estimate"]);
export type DisclosureKind = z.infer<typeof DisclosureKindSchema>;

/** Quotes are kept short (fair use): at most this many words. */
export const MAX_QUOTE_WORDS = 25;

export const DisclosureSchema = z
  .object({
    id: z.string().min(1),
    kind: DisclosureKindSchema,
    company: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD"),
    /** Tokens as a number, or a percentage (0-100) when period is "share_percent". */
    value: z.number().finite().nonnegative(),
    unit: z.string().min(1),
    period: DisclosurePeriodSchema,
    as_stated: z.string().min(1),
    scope: DisclosureScopeSchema,
    speaker: z.string(),
    venue: z.string(),
    source_url: z.url(),
    secondary_url: z.url().nullable().optional(),
    verified: z.boolean(),
    notes: z.string(),
  })
  .superRefine((d, ctx) => {
    if (d.period === "share_percent" && (d.unit !== "percent" || d.value > 100))
      ctx.addIssue({
        code: "custom",
        message: `${d.id}: a share is a percentage (unit "percent", 0-100)`,
      });
    if (d.period !== "share_percent" && d.unit !== "tokens")
      ctx.addIssue({ code: "custom", message: `${d.id}: rates and totals are in tokens` });
    if (wordCount(d.as_stated) > MAX_QUOTE_WORDS)
      ctx.addIssue({
        code: "custom",
        message: `${d.id}: quote longer than ${MAX_QUOTE_WORDS} words`,
      });
  });
export type Disclosure = z.infer<typeof DisclosureSchema>;

/** Words in a quote (whitespace-separated; a CJK run counts as one word per clause). */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export const DisclosuresFileSchema = z.array(DisclosureSchema);

export const SCOPE_LABELS: Readonly<Record<DisclosureScope, string>> = {
  all_surfaces: "All surfaces (apps + API)",
  api_only: "API only",
  single_gateway: "Single gateway",
  consumer_app: "Consumer app",
  unknown: "Scope not stated",
};

const DAYS_PER: Partial<Record<DisclosurePeriod, number>> = {
  per_day: 1,
  per_minute: 1 / 1440,
  per_month: 365.25 / 12,
  per_week: 7,
  per_quarter: 365.25 / 4,
  per_year: 365.25,
};

/**
 * Tokens per day for rate disclosures, so different periods line up. Null for cumulative
 * totals and shares, which have no daily rate.
 */
export function tokensPerDay(d: Pick<Disclosure, "value" | "period">): number | null {
  const days = DAYS_PER[d.period];
  return days === undefined ? null : d.value / days;
}

export function isShare(d: Pick<Disclosure, "period">): boolean {
  return d.period === "share_percent";
}

/** Parses the file; invalid files throw at build time (the JSON ships with the app). */
export function parseDisclosures(input: unknown): Disclosure[] {
  return DisclosuresFileSchema.parse(input);
}

/** Verified official entries (the main view). */
export function officialEntries(list: readonly Disclosure[]): Disclosure[] {
  return list.filter((d) => d.verified && d.kind === "official");
}

/** Verified analyst estimates (shown separately, clearly labelled as not official). */
export function estimateEntries(list: readonly Disclosure[]): Disclosure[] {
  return list.filter((d) => d.verified && d.kind === "estimate");
}

/** Companies that have published no official token totals (said on the page, not implied). */
export const NO_OFFICIAL_TOTALS = ["Anthropic", "Meta", "xAI", "Mistral"] as const;

/** Rates measured per minute are instantaneous throughput (possibly a peak); longer periods are averages. */
export function rateBasis(d: Pick<Disclosure, "period">): "instant" | "average" | null {
  if (d.period === "per_minute") return "instant";
  return DAYS_PER[d.period] === undefined ? null : "average";
}

/**
 * Company id for colour, from the free-text company name. Only companies with a palette slot
 * get their colour; the rest are neutral and identified by direct labels.
 */
export function disclosureCompanyId(company: string): string {
  const c = company.toLowerCase();
  if (c.startsWith("google")) return "google";
  if (c.startsWith("openai")) return "openai";
  if (c.startsWith("anthropic")) return "anthropic";
  if (c.startsWith("deepseek")) return "deepseek";
  if (c.startsWith("alibaba")) return "qwen";
  if (c.startsWith("xai")) return "x-ai";
  if (c.startsWith("zhipu")) return "z-ai";
  return "other";
}

export interface DisclosureSeries {
  key: string;
  company: string;
  scope: DisclosureScope;
  /** Points in date order; one line joins them, never across scopes. */
  points: { d: Disclosure; perDay: number }[];
}

/** One series per company + scope, from rate entries only, in date order. */
export function rateSeries(list: readonly Disclosure[]): DisclosureSeries[] {
  const map = new Map<string, DisclosureSeries>();
  for (const d of list) {
    const perDay = tokensPerDay(d);
    if (perDay == null || perDay <= 0) continue;
    const key = `${d.company}::${d.scope}`;
    const s = map.get(key) ?? { key, company: d.company, scope: d.scope, points: [] };
    s.points.push({ d, perDay });
    map.set(key, s);
  }
  return [...map.values()]
    .map((s) => ({ ...s, points: s.points.sort((a, b) => a.d.date.localeCompare(b.d.date)) }))
    .sort((a, b) => a.company.localeCompare(b.company) || a.scope.localeCompare(b.scope));
}

/** Verified entries grouped by company (companies A-Z, newest entry first). */
export function verifiedByCompany(
  list: readonly Disclosure[],
): { company: string; entries: Disclosure[] }[] {
  const groups = new Map<string, Disclosure[]>();
  for (const d of list) {
    if (!d.verified) continue;
    const arr = groups.get(d.company) ?? [];
    arr.push(d);
    groups.set(d.company, arr);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([company, entries]) => ({
      company,
      entries: entries.sort((a, b) => b.date.localeCompare(a.date)),
    }));
}

export const DISCLOSURES: readonly Disclosure[] = parseDisclosures(raw);
