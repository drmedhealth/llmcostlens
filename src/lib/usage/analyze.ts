import { baseSlug, stripCompanyPrefix, stripDateTokens } from "@/lib/data/normalize";
import { canonicalCompanyId, companyLabel } from "@/lib/data/companies";
import type { ModelRecord } from "@/lib/data/schemas";

import type { UsageRecord } from "./csv";

export interface ModelUsage {
  /** The name as it appears in the file. */
  raw: string;
  /** Catalogue match, when one was found. */
  match: ModelRecord | null;
  name: string;
  companyId: string;
  company: string;
  cost: number;
  tokens: number;
  promptTokens: number;
  completionTokens: number;
  requests: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  /** cost / tokens, when both are known. */
  effectivePrice: number | null;
}

export interface UsageSummary {
  models: ModelUsage[];
  /** Ascending dates with total cost per day (days without rows are absent). */
  days: { date: string; cost: number; tokens: number }[];
  first: string | null;
  last: string | null;
  /** Calendar days covered, inclusive (at least 1). */
  spanDays: number;
  cost: number;
  tokens: number;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  hasCost: boolean;
  hasTokens: boolean;
  hasSplit: boolean;
  /** Spend per 30 days at the file's average daily rate. */
  monthlyRate: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  hasCache: boolean;
  hasRequests: boolean;
  /** Spend by API key / app / project, and by provider, when the file has those columns. */
  groups: Breakdown[];
  providers: Breakdown[];
}

export interface Breakdown {
  name: string;
  cost: number;
  tokens: number;
  requests: number;
}

function breakdown(map: Map<string, Breakdown>): Breakdown[] {
  return [...map.values()].sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
}

/** "DeepSeek V4 Flash 0731" and "DeepSeek V4 Flash 0423" are one model for advice purposes. */
const family = (name: string) => stripDateTokens(name).toLowerCase().trim();

const NOT_A_SWAP = /\bbatch\b|\bpreview\b|\bexp\b|experimental/i;

const slugKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/^~/, "")
    .replace(/:[a-z-]+$/, "")
    .replace(/-\d{8}$/, "")
    .replace(/[^a-z0-9]+/g, "");

/**
 * Finds a file's model name in OpenRouter's catalogue: by id or slug ("anthropic/claude-x"),
 * by the slug without company or date ("claude-x-20261001"), or by display name with or
 * without the "Company: " prefix.
 */
export function matchModel(raw: string, catalogue: readonly ModelRecord[]): ModelRecord | null {
  const target = raw.trim();
  if (!target) return null;
  const keys = new Set<string>();
  keys.add(slugKey(target));
  keys.add(slugKey(stripCompanyPrefix(target)));
  if (target.includes("/")) keys.add(slugKey(target.split("/").pop() ?? ""));
  for (const m of catalogue) {
    const candidates = [
      m.id,
      m.slug,
      baseSlug(m.slug),
      m.id.split("/").pop() ?? "",
      baseSlug(m.slug).split("/").pop() ?? "",
      m.name,
      stripCompanyPrefix(m.name),
    ];
    if (candidates.some((c) => keys.has(slugKey(c)))) return m;
  }
  return null;
}

function companyOf(raw: string, match: ModelRecord | null): string {
  const prefix = (match?.id ?? raw).split("/")[0] ?? "";
  if ((match?.id ?? raw).includes("/")) return canonicalCompanyId(prefix);
  const named = /^([^:]+):/.exec(raw)?.[1];
  return named ? canonicalCompanyId(named.replace(/\s+/g, "")) : "other";
}

export function summarize(
  records: readonly UsageRecord[],
  catalogue: readonly ModelRecord[],
): UsageSummary {
  const byModel = new Map<string, ModelUsage>();
  const byDay = new Map<string, { cost: number; tokens: number }>();
  const groups = new Map<string, Breakdown>();
  const providers = new Map<string, Breakdown>();
  const addTo = (map: Map<string, Breakdown>, name: string | null | undefined, r: UsageRecord) => {
    if (!name) return;
    const b = map.get(name) ?? { name, cost: 0, tokens: 0, requests: 0 };
    b.cost += r.cost ?? 0;
    b.tokens += r.tokens ?? 0;
    b.requests += r.requests ?? 0;
    map.set(name, b);
  };
  let hasCache = false;
  let hasRequests = false;
  let hasCost = false;
  let hasTokens = false;
  let hasSplit = false;
  for (const r of records) {
    const key = r.model.trim();
    let m = byModel.get(key);
    if (!m) {
      const match = matchModel(key, catalogue);
      const companyId = companyOf(key, match);
      m = {
        raw: key,
        match,
        name: match ? stripCompanyPrefix(match.name) : stripCompanyPrefix(key),
        companyId,
        company: companyLabel(companyId),
        cost: 0,
        tokens: 0,
        promptTokens: 0,
        completionTokens: 0,
        requests: 0,
        cachedTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        effectivePrice: null,
      };
      byModel.set(key, m);
    }
    if (r.cost != null) {
      hasCost = true;
      m.cost += r.cost;
    }
    if (r.tokens != null) {
      hasTokens = true;
      m.tokens += r.tokens;
    }
    if (r.promptTokens != null || r.completionTokens != null) {
      hasSplit = true;
      m.promptTokens += r.promptTokens ?? 0;
      m.completionTokens += r.completionTokens ?? 0;
    }
    m.requests += r.requests ?? 0;
    if (r.requests != null) hasRequests = true;
    if (r.cachedTokens != null || r.cacheWriteTokens != null) hasCache = true;
    m.cachedTokens += r.cachedTokens ?? 0;
    m.cacheWriteTokens += r.cacheWriteTokens ?? 0;
    m.reasoningTokens += r.reasoningTokens ?? 0;
    addTo(groups, r.group, r);
    addTo(providers, r.provider, r);
    if (r.date) {
      const d = byDay.get(r.date) ?? { cost: 0, tokens: 0 };
      d.cost += r.cost ?? 0;
      d.tokens += r.tokens ?? 0;
      byDay.set(r.date, d);
    }
  }
  const models = [...byModel.values()]
    .map((m) => ({ ...m, effectivePrice: m.cost > 0 && m.tokens > 0 ? m.cost / m.tokens : null }))
    .sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
  const days = [...byDay.entries()]
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = days[0]?.date ?? null;
  const last = days[days.length - 1]?.date ?? null;
  const spanDays =
    first && last ? Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1 : 1;
  const sum = (f: (m: ModelUsage) => number) => models.reduce((a, m) => a + f(m), 0);
  const cost = sum((m) => m.cost);
  return {
    models,
    days,
    first,
    last,
    spanDays,
    cost,
    tokens: sum((m) => m.tokens),
    requests: sum((m) => m.requests),
    promptTokens: sum((m) => m.promptTokens),
    completionTokens: sum((m) => m.completionTokens),
    hasCost,
    hasTokens,
    hasSplit,
    monthlyRate: (cost / spanDays) * 30,
    cachedTokens: sum((m) => m.cachedTokens),
    cacheWriteTokens: sum((m) => m.cacheWriteTokens),
    reasoningTokens: sum((m) => m.reasoningTokens),
    hasCache,
    hasRequests,
    groups: breakdown(groups),
    providers: breakdown(providers),
  };
}

/** Blended list price per token with prompt share `p` (0..1). */
export function listPrice(m: Pick<ModelRecord, "prompt" | "completion">, p: number): number | null {
  if (m.prompt == null || m.completion == null) return null;
  return p * m.prompt + (1 - p) * m.completion;
}

export interface Alternative {
  model: ModelRecord;
  name: string;
  companyId: string;
  price: number;
  sameCompany: boolean;
  /** Estimated saving per 30 days if all of this model's tokens moved, at list prices. */
  monthlySaving: number;
}

export interface Suggestion {
  usage: ModelUsage;
  /** Price per token used for the comparison (effective when known, otherwise list). */
  currentPrice: number;
  /** Tokens per 30 days used for the saving estimate. */
  monthlyTokens: number;
  alternatives: Alternative[];
}

/**
 * Cheaper models worth TESTING for each model that carries real spend. Candidates must be at
 * least `minCut` cheaper at list price, have at least the current context window (capped at
 * 128k), not be retired or free-tier variants, and, when `proven` is given, be among the models
 * with real recent volume on OpenRouter. Same-company options come first. Savings assume every
 * token moves and quality holds, which is exactly what the user has to test.
 */
export function suggestSavings(
  summary: UsageSummary,
  catalogue: readonly ModelRecord[],
  opts: { promptShare: number; proven?: ReadonlySet<string>; today?: string; minCut?: number },
): Suggestion[] {
  const minCut = opts.minCut ?? 0.3;
  const p =
    summary.hasSplit && summary.promptTokens + summary.completionTokens > 0
      ? summary.promptTokens / (summary.promptTokens + summary.completionTokens)
      : opts.promptShare;
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const out: Suggestion[] = [];
  for (const usage of summary.models) {
    if (summary.cost > 0 && usage.cost / summary.cost < 0.03) continue;
    // Only models we can identify: without knowing the model, a "cheaper" pick means nothing.
    if (!usage.match) continue;
    const list = usage.match ? listPrice(usage.match, p) : null;
    const currentPrice = usage.effectivePrice ?? list;
    if (currentPrice == null || currentPrice <= 0) continue;
    const tokens = usage.tokens > 0 ? usage.tokens : usage.cost / currentPrice;
    const monthlyTokens = (tokens / summary.spanDays) * 30;
    const needContext = Math.min(usage.match?.context ?? 0, 128_000);
    const alternatives = catalogue
      .filter((m) => m.id !== usage.match?.id && !/:free$/.test(m.id))
      // Not drop-in swaps for a live app: batch is a delayed billing mode (its own tip), and
      // preview / experimental models can change or vanish without notice.
      .filter((m) => !NOT_A_SWAP.test(`${m.id} ${m.name}`))
      .filter((m) => !m.expires || m.expires > today)
      .filter((m) => (m.context ?? 0) >= needContext)
      .filter((m) => !opts.proven || opts.proven.size === 0 || opts.proven.has(baseSlug(m.slug)))
      .map((m) => ({ m, price: listPrice(m, p) }))
      .filter((x): x is { m: ModelRecord; price: number } => x.price != null && x.price > 0)
      .filter((x) => x.price <= currentPrice * (1 - minCut))
      .map(({ m, price }) => {
        const companyId = canonicalCompanyId(m.id.split("/")[0] ?? "");
        return {
          model: m,
          name: stripCompanyPrefix(m.name),
          companyId,
          price,
          sameCompany: companyId === usage.companyId,
          monthlySaving: monthlyTokens * (currentPrice - price),
        };
      })
      // Another dated snapshot of the model already in use is not a different model.
      .filter((a) => family(a.name) !== family(usage.name))
      // Same company first (closest in behaviour), then the most expensive of the cheaper
      // options: the smallest step down is the likeliest to hold quality.
      .sort((a, b) => Number(b.sameCompany) - Number(a.sameCompany) || b.price - a.price)
      // One entry per model: dated snapshots of the same model collapse to the first.
      .filter((a, i, all) => all.findIndex((x) => family(x.name) === family(a.name)) === i)
      .slice(0, 3);
    if (alternatives.length > 0) out.push({ usage, currentPrice, monthlyTokens, alternatives });
  }
  return out.slice(0, 6);
}

export interface Tip {
  id: string;
  title: string;
  body: string;
}

/** Plain, data-triggered tips. Each fires only when the file shows the pattern. */
export function usageTips(summary: UsageSummary): Tip[] {
  const tips: Tip[] = [];
  const top = summary.models[0];
  if (top && summary.cost > 0 && top.cost / summary.cost >= 0.6 && summary.models.length > 1)
    tips.push({
      id: "concentration",
      title: `${Math.round((top.cost / summary.cost) * 100)}% of spend is one model`,
      body: `${top.name} carries most of your bill. Routing only its simpler requests (classification, extraction, short answers) to a cheaper model often saves the most with the least risk.`,
    });
  const split = summary.promptTokens + summary.completionTokens;
  const cacheHit =
    summary.hasCache && summary.promptTokens > 0
      ? summary.cachedTokens / summary.promptTokens
      : null;
  if (
    summary.hasSplit &&
    split > 0 &&
    summary.promptTokens / split >= 0.75 &&
    (cacheHit == null || cacheHit < 0.5)
  )
    tips.push({
      id: "caching",
      title: `${Math.round((summary.promptTokens / split) * 100)}% of tokens are input`,
      body:
        cacheHit == null
          ? "Input-heavy workloads usually resend the same system prompt or documents. Prompt caching (supported by Anthropic, OpenAI, Google and DeepSeek models) bills repeated input at a fraction of the price."
          : `Only ${Math.round(cacheHit * 100)}% of your input was read from cache. Put the fixed part of each prompt (instructions, tools, documents) first and keep it byte-identical so more of it is reused.`,
    });
  const premiumShort = summary.models.filter((m) => {
    if (!m.match || m.requests <= 0 || !summary.hasSplit || m.cost <= 0) return false;
    const price = listPrice(m.match, 0.8);
    return (
      price != null &&
      price >= 5e-6 &&
      m.promptTokens / m.requests < 2000 &&
      m.completionTokens / m.requests < 300
    );
  });
  if (premiumShort.length > 0)
    tips.push({
      id: "model-fit",
      title: "Short requests on a premium model",
      body: `${premiumShort.map((m) => m.name).join(", ")} handles requests averaging under 2k tokens in and 300 out. Short, simple tasks like these often run just as well on a smaller model at a fraction of the price.`,
    });
  if (summary.hasSplit && split > 0 && summary.completionTokens / split >= 0.5)
    tips.push({
      id: "output",
      title: "Output tokens dominate",
      body: "Output costs several times more than input on most models. Setting max_tokens, asking for shorter or structured answers, and turning off reasoning where it is not needed cut the expensive part.",
    });
  if (summary.requests > 0 && summary.tokens > 0 && summary.tokens / summary.requests > 20_000)
    tips.push({
      id: "context",
      title: `${Math.round(summary.tokens / summary.requests / 1000)}k tokens per request on average`,
      body: "Long requests often carry history or documents the model does not need. Trimming conversation history or retrieving only relevant chunks lowers every call.",
    });
  if (summary.monthlyRate >= 100)
    tips.push({
      id: "batch",
      title: "Send work that can wait as a batch",
      body: "Anthropic, OpenAI and Google bill batch requests at about half price in exchange for results within hours, not seconds. Evaluations, bulk extraction and nightly jobs rarely need an instant answer.",
    });
  if (summary.models.some((m) => m.cost > 0 && m.match?.expires))
    tips.push({
      id: "retiring",
      title: "A model you use has a retirement date",
      body: "OpenRouter lists an expiry date for at least one of your models. Plan the switch early and test the replacement before it is forced.",
    });
  return tips;
}
