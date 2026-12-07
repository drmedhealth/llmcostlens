/**
 * Usage export import, entirely in the browser. No provider documents the columns of its
 * dashboard CSV, so columns are detected from their headers by ranked keyword rules and the user
 * can correct every guess. Field names of the providers' usage APIs (OpenRouter /activity,
 * OpenAI organization usage and costs, Anthropic usage and cost reports) are matched exactly.
 * Two layouts are supported:
 *  - long: one row per (date, model, ...) with cost / tokens / requests columns;
 *  - wide: one row per date and one column per model (a chart export), all one metric.
 */

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

const MAX_ROWS = 200_000;

function detectDelimiter(firstLine: string): string {
  const counts = [",", ";", "\t"].map((d) => ({ d, n: firstLine.split(d).length - 1 }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0] && counts[0].n > 0 ? counts[0].d : ",";
}

/** RFC 4180-style parser: quoted fields, doubled quotes, CRLF, BOM, comma/semicolon/tab. */
export function parseCsv(text: string): CsvTable {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delim = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      if (rows.length > MAX_ROWS) break;
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  const [headers = [], ...body] = rows;
  return { headers: headers.map((h) => h.trim()), rows: body };
}

export type ColumnRole =
  | "date"
  | "model"
  | "cost"
  | "tokens"
  | "promptTokens"
  | "completionTokens"
  | "cachedTokens"
  | "cacheWriteTokens"
  | "reasoningTokens"
  | "requests"
  | "provider"
  | "group";

export const ROLE_LABELS: Readonly<Record<ColumnRole, string>> = {
  date: "Date",
  model: "Model",
  cost: "Cost",
  tokens: "Total tokens",
  promptTokens: "Input / prompt tokens",
  completionTokens: "Output / completion tokens",
  cachedTokens: "Cached input tokens (read)",
  cacheWriteTokens: "Cache write tokens",
  reasoningTokens: "Reasoning tokens",
  requests: "Requests",
  provider: "Provider",
  group: "API key / app / project",
};

export type ColumnMap = Partial<Record<ColumnRole, number>>;

/** "startTime" -> "start time", "cost_usd" -> "cost usd", "Spend ($)" -> "spend $". */
export const normHeader = (h: string) =>
  h
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9$]+/g, " ")
    .trim();

const CACHE = /\b(cache|cached|caching)\b/;
const MONEY = /\b(cost|costs|spend|spent|usd|price|amount|charge|charges|billed)\b|\$/;
const TOOLISH = /\b(search|tool|tools|web|image|images|audio|media|fetch|fetches)\b/;
type Test = (h: string) => boolean;

/**
 * Header tests per role, most specific role first. Each role has tiers: the first tier that
 * matches any free column wins, and within a tier the leftmost column wins. Each column gets at
 * most one role.
 */
const RULES: readonly [ColumnRole, Test[]][] = [
  [
    "cacheWriteTokens",
    [
      (h) => /^(input )?cache (creation|write)( input)? tokens$/.test(h),
      (h) => CACHE.test(h) && /\b(write|writes|creation|created)\b/.test(h) && !MONEY.test(h),
    ],
  ],
  [
    "cachedTokens",
    [
      (h) =>
        /^(cached tokens|input cached tokens|cache read input tokens|cached input tokens)$/.test(h),
      (h) => CACHE.test(h) && !MONEY.test(h) && !/\b(discount|hit|hits|source|id)\b/.test(h),
    ],
  ],
  ["reasoningTokens", [(h) => /\breasoning\b/.test(h) && /\btokens?\b|^reasoning$/.test(h)]],
  [
    "promptTokens",
    [
      (h) => /^(prompt tokens|input tokens|tokens prompt|uncached input tokens)$/.test(h),
      (h) =>
        /\b(prompt|input)\b/.test(h) &&
        /\btokens?\b|\busage\b|^input$|^prompt$/.test(h) &&
        !CACHE.test(h) &&
        !MONEY.test(h) &&
        !TOOLISH.test(h) &&
        !/\b(text|native)\b/.test(h),
    ],
  ],
  [
    "completionTokens",
    [
      (h) => /^(completion tokens|output tokens|tokens completion)$/.test(h),
      (h) =>
        /\b(completion|output)\b/.test(h) &&
        /\btokens?\b|\busage\b|^output$|^completion$/.test(h) &&
        !MONEY.test(h) &&
        !TOOLISH.test(h) &&
        !/\b(text|native)\b/.test(h),
    ],
  ],
  [
    "tokens",
    [
      (h) => /^(total tokens|tokens|total usage)$/.test(h),
      (h) =>
        /\btokens?\b/.test(h) &&
        !/\b(prompt|input|completion|output|reasoning|cached|cache|native|text|audio|image|type|description)\b/.test(
          h,
        ) &&
        !MONEY.test(h),
    ],
  ],
  [
    "requests",
    [
      (h) => /^(requests|num model requests|request count|calls|generations)$/.test(h),
      (h) =>
        /\b(requests?|calls?|count|generations?)\b/.test(h) &&
        !/\btokens?\b/.test(h) &&
        !TOOLISH.test(h) &&
        !/\b(id|ids)\b/.test(h),
    ],
  ],
  [
    "cost",
    [
      // Exact spellings first, so "Cost" beats "Cost in micros" and "List cost".
      (h) =>
        /^(cost|costs|spend|spent|total cost|cost usd|usd|amount|amount value|cost \$|spend \$|\$|usage usd|response cost|charges?|billed)$/.test(
          h,
        ),
      (h) =>
        MONEY.test(h) &&
        !/\btokens?\b|\brequests?\b|\b(list|unrounded|micros|input|output|prompt|completion|currency|unit|byok|discount|per)\b/.test(
          h,
        ),
      (h) => MONEY.test(h) && !/\btokens?\b|\brequests?\b|\b(currency|unit)\b/.test(h),
      // OpenRouter's API calls spend "usage"; never a date or a unit column.
      (h) =>
        /^(usage|credits?|credits used)$/.test(h) ||
        (/\b(usage|credits?)\b/.test(h) &&
          !/\b(date|day|time|start|end|unit|amount|type|byok|tokens?)\b/.test(h)),
    ],
  ],
  [
    "date",
    [
      (h) =>
        /^(date|day|usage date|usage start date|start time|starting at|created at|timestamp|time|period|bucket start)$/.test(
          h,
        ),
      (h) =>
        /\b(date|day|time|timestamp|created|period|start|starting|month|week)\b/.test(h) &&
        !/\b(end|ending|latency|duration|generation time)\b/.test(h),
    ],
  ],
  [
    "model",
    [
      (h) => /^(model|model name|model id|model slug|models?)$/.test(h),
      (h) =>
        /\b(model|slug|permaslug)\b/.test(h) &&
        !/\b(provider|endpoint|group|description|consumption)\b/.test(h),
      (h) => /\bsku description\b|\bmeter name\b|\busage type\b/.test(h),
    ],
  ],
  ["provider", [(h) => /\b(provider|provider name)\b/.test(h) && !/\bid\b/.test(h)]],
  [
    "group",
    [
      (h) =>
        /^(api key|key name|key|api key name|app|application|project|project name|workspace|team|label)$/.test(
          h,
        ),
      (h) =>
        /\b(api key|key|app|application|project|workspace|team|label|tag|tags)\b/.test(h) &&
        !MONEY.test(h) &&
        !/\btokens?\b|\b(number|hierarchy|byok)\b/.test(h),
      (h) => /\b(user|end user)\b/.test(h) && !/\bagent\b/.test(h),
    ],
  ],
];

export function detectColumns(headers: readonly string[]): ColumnMap {
  const map: ColumnMap = {};
  const taken = new Set<number>();
  const normed = headers.map(normHeader);
  for (const [role, tiers] of RULES) {
    for (const test of tiers) {
      const index = normed.findIndex((h, i) => !taken.has(i) && h !== "" && test(h));
      if (index >= 0) {
        map[role] = index;
        taken.add(index);
        break;
      }
    }
  }
  return map;
}

/** What one unit in the cost column is worth in US dollars. */
export type CostUnit = "usd" | "cents" | "micros";
export const COST_UNIT_SCALE: Readonly<Record<CostUnit, number>> = {
  usd: 1,
  cents: 0.01,
  micros: 1e-6,
};

/** "Cost in micros" -> micros, "amount_cents" -> cents; otherwise dollars. */
export function detectCostUnit(headers: readonly string[], map: ColumnMap): CostUnit {
  const h = map.cost === undefined ? "" : normHeader(headers[map.cost] ?? "");
  if (/\bmicros?\b/.test(h)) return "micros";
  if (/\bcents?\b/.test(h)) return "cents";
  return "usd";
}

/** "$1,234.50", "USD 3", "1 234" -> numbers; "true" / "false" are not numbers. */
export function parseNumber(value: string | undefined): number | null {
  if (value == null) return null;
  const t = value
    .trim()
    .replace(/^\$|^USD\s*|\s*USD$/gi, "")
    .replace(/[\s,_]/g, "");
  if (t === "" || t === "-") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Many date spellings -> YYYY-MM-DD (UTC day), or null. */
export function parseDay(value: string | undefined): string | null {
  if (!value) return null;
  const t = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (us) return `${us[3]}-${us[1]?.padStart(2, "0")}-${us[2]?.padStart(2, "0")}`;
  if (/^\d{10}(\.\d+)?$/.test(t)) return new Date(Number(t) * 1000).toISOString().slice(0, 10);
  if (/^\d{13}$/.test(t)) return new Date(Number(t)).toISOString().slice(0, 10);
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

export interface UsageRecord {
  date: string | null;
  model: string;
  /** US dollars. */
  cost: number | null;
  tokens: number | null;
  /** All input tokens, cached ones included. */
  promptTokens: number | null;
  completionTokens: number | null;
  requests: number | null;
  /** Input tokens read from the prompt cache (a subset of promptTokens). */
  cachedTokens?: number | null;
  /** Input tokens written to the prompt cache (a subset of promptTokens). */
  cacheWriteTokens?: number | null;
  reasoningTokens?: number | null;
  provider?: string | null;
  /** API key, app, project or workspace, when the file has one. */
  group?: string | null;
}

/** Long layout: one record per row. Rows without a model are skipped. */
export function toRecords(
  table: CsvTable,
  map: ColumnMap,
  opts: { costUnit?: CostUnit } = {},
): UsageRecord[] {
  const scale = COST_UNIT_SCALE[opts.costUnit ?? "usd"];
  const get = (row: string[], role: ColumnRole) =>
    map[role] === undefined ? undefined : row[map[role] ?? -1];
  // Anthropic reports uncached input separately: add the cache columns back for all input.
  const uncachedInput =
    map.promptTokens !== undefined && /uncached/i.test(table.headers[map.promptTokens] ?? "");
  const out: UsageRecord[] = [];
  for (const row of table.rows) {
    const model = (get(row, "model") ?? "").trim();
    if (!model) continue;
    const cachedTokens = parseNumber(get(row, "cachedTokens"));
    const cacheWriteTokens = parseNumber(get(row, "cacheWriteTokens"));
    let promptTokens = parseNumber(get(row, "promptTokens"));
    if (promptTokens != null && uncachedInput)
      promptTokens += (cachedTokens ?? 0) + (cacheWriteTokens ?? 0);
    const completionTokens = parseNumber(get(row, "completionTokens"));
    let tokens = parseNumber(get(row, "tokens"));
    if (tokens == null && (promptTokens != null || completionTokens != null))
      tokens = (promptTokens ?? 0) + (completionTokens ?? 0);
    const rawCost = parseNumber(get(row, "cost"));
    const text = (role: ColumnRole) => (get(row, role) ?? "").trim() || null;
    out.push({
      date: parseDay(get(row, "date")),
      model,
      cost: rawCost == null ? null : rawCost * scale,
      tokens,
      promptTokens,
      completionTokens,
      requests: parseNumber(get(row, "requests")),
      cachedTokens,
      cacheWriteTokens,
      reasoningTokens: parseNumber(get(row, "reasoningTokens")),
      provider: text("provider"),
      group: text("group"),
    });
  }
  return out;
}

export type WideMetric = "cost" | "tokens" | "requests";

/** Columns of a wide table that hold numbers (every column except the date). */
export function wideModelColumns(table: CsvTable, dateIndex: number): number[] {
  return table.headers
    .map((_, i) => i)
    .filter((i) => i !== dateIndex)
    .filter((i) => table.rows.some((r) => parseNumber(r[i]) != null));
}

/** Wide layout: each non-date column is a model, its cells are `metric` values. */
export function wideToRecords(
  table: CsvTable,
  dateIndex: number,
  metric: WideMetric,
): UsageRecord[] {
  const cols = wideModelColumns(table, dateIndex).filter(
    (i) => !/^(total|sum|all)$/i.test(table.headers[i]?.trim() ?? ""),
  );
  const out: UsageRecord[] = [];
  for (const row of table.rows) {
    const date = parseDay(row[dateIndex]);
    for (const i of cols) {
      const v = parseNumber(row[i]);
      if (v == null || v === 0) continue;
      out.push({
        date,
        model: table.headers[i] ?? `Column ${i + 1}`,
        cost: metric === "cost" ? v : null,
        tokens: metric === "tokens" ? v : null,
        promptTokens: null,
        completionTokens: null,
        requests: metric === "requests" ? v : null,
      });
    }
  }
  return out;
}

/** Wide when there is a date column, no model column, and several numeric columns. */
export function looksWide(table: CsvTable, map: ColumnMap): boolean {
  if (map.model !== undefined || map.date === undefined) return false;
  return wideModelColumns(table, map.date).length >= 2;
}

/** A guess at what a wide table's numbers are, from its headers or values. */
export function guessWideMetric(table: CsvTable): WideMetric {
  const all = table.headers.join(" ").toLowerCase();
  if (/token/.test(all)) return "tokens";
  if (/request/.test(all)) return "requests";
  return "cost";
}
