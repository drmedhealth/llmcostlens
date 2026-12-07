import { z } from "zod";

import raw from "@/data/disclosures.json";

/**
 * Official token disclosures (company statements, earnings calls, keynotes). They are a
 * different measurement from the OpenRouter series and are never merged into it: every entry
 * carries its own scope, and the UI shows only entries with `verified: true`.
 */
export const DisclosurePeriodSchema = z.enum([
  "per_month",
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

export const DisclosureSchema = z.object({
  id: z.string().min(1),
  company: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD"),
  /** Tokens as a number (or a percentage when period is "share_percent"). */
  value: z.number().finite().nonnegative(),
  unit: z.string().min(1),
  period: DisclosurePeriodSchema,
  as_stated: z.string().min(1),
  scope: DisclosureScopeSchema,
  speaker: z.string(),
  venue: z.string(),
  source_url: z.url(),
  secondary_url: z.url().optional(),
  verified: z.boolean(),
  notes: z.string(),
});
export type Disclosure = z.infer<typeof DisclosureSchema>;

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
