import { citation } from "@/lib/data/citation";
import { OTHER_COMPANY, type Dataset } from "@/lib/data/normalize";

import { DEFAULT_PROMPT_SHARE } from "./cost";
import { compact, pct, signedPct, usd } from "./format";
import { computeKpis, insights } from "./insights";
import { groupSeries, rankGroups, type DayWindow } from "./series";
import { hhiBand, periodChange } from "./stats";

/**
 * Deterministic plain-text summary of the data for the analyst. Every number here is computed
 * in code; the AI only narrates it. Kept compact so it fits any provider's context cheaply.
 */
export function buildSummary(
  ds: Dataset,
  w: DayWindow,
  promptShare = DEFAULT_PROMPT_SHARE,
): string {
  const k = computeKpis(ds, w, promptShare);
  const companies = rankGroups(
    groupSeries(ds, "company").filter((g) => g.key !== OTHER_COMPANY),
    w,
  );
  const models = rankGroups(
    groupSeries(ds, "model").filter((g) => !g.members[0]?.isOther),
    w,
  );
  const windowTotal = k.windowTokens || 1;
  const lines: string[] = [];
  lines.push(`DATA: ${citation(ds.meta)}`);
  if (ds.meta.sample)
    lines.push("WARNING: this is synthetic SAMPLE data, not real usage. Say so in every answer.");
  lines.push(
    `WINDOW: ${ds.dates[w.start] ?? "?"} to ${ds.dates[w.end] ?? "?"} (${k.windowDays} days). Scope: OpenRouter marketplace only, not any company's total usage.`,
  );
  lines.push(
    `TOTALS: ${compact(k.windowTokens)} tokens in window; latest day ${compact(k.latestTokens)} (DoD ${signedPct(k.dayOverDay)}); WoW ${signedPct(k.weekOverWeek)}; MoM ${signedPct(k.monthOverMonth)}.`,
  );
  lines.push(
    `CONCENTRATION: company HHI ${Math.round(k.hhi)} (${hhiBand(k.hhi)}; DOJ/FTC 2023 bands as a reading aid).`,
  );
  lines.push(
    k.pricedShare > 0
      ? `ESTIMATED SPEND at list price with prompt share ${Math.round(promptShare * 100)}%: ${usd(k.estSpend)} (covers ${pct(k.pricedShare)} of tokens that had a price; ignores caching, discounts, free and BYOK traffic).`
      : "ESTIMATED SPEND: unavailable (list prices could not be looked up). Do not estimate spend.",
  );
  lines.push("COMPANIES (share of window tokens, WoW):");
  for (const c of companies.slice(0, 10)) {
    lines.push(
      `- ${c.label}: ${pct(c.total / windowTotal)}, WoW ${signedPct(periodChange(c.values, 7, w.end))}`,
    );
  }
  lines.push("TOP MODELS (share, WoW, company):");
  for (const m of models.slice(0, 15)) {
    lines.push(
      `- ${m.label} (${m.company}): ${pct(m.total / windowTotal)}, WoW ${signedPct(periodChange(m.values, 7, w.end))}`,
    );
  }
  const changes = insights(ds, 8);
  if (changes.length) {
    lines.push("WHAT CHANGED (last 7 days vs previous 7):");
    for (const c of changes) lines.push(`- ${c.title}. ${c.detail}`);
  }
  lines.push(
    "CAVEAT: tokenizers differ between companies, so cross-company token comparisons are approximate.",
  );
  return lines.join("\n");
}

export const ANALYST_SYSTEM = `You are the narrator for LLMCostLens, a dashboard of AI token usage on the OpenRouter marketplace.
You are given a SUMMARY computed by code. Rules:
- Use only numbers that appear in the SUMMARY. Never invent, estimate or recompute figures.
- If the question needs data that is not in the SUMMARY, say so plainly.
- Keep the scope clear: this is one marketplace, not any company's total usage.
- Mention the tokenizer caveat when you compare companies, and that spend is an estimate at list price.
- If the SUMMARY says it is sample data, start by saying the numbers are synthetic.
- Answer in short paragraphs or bullet points, plain text, no tables, under 220 words.`;

export const SUGGESTED_QUESTIONS = [
  "Summarise this window in three bullet points.",
  "Which companies gained or lost share this week?",
  "How concentrated is the market, and what does that mean?",
  "Which models are new or rising fastest?",
  "Where is the estimated spend going?",
] as const;

export function analystUserMessage(summary: string, question: string): string {
  return `SUMMARY\n${summary}\n\nQUESTION\n${question.trim()}`;
}
