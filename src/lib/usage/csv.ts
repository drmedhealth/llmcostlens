/**
 * Usage CSV import, entirely in the browser. OpenRouter's Activity export does not document its
 * columns, and OpenAI / Anthropic console exports differ again, so columns are detected from
 * their headers and the user can correct every guess. Two layouts are supported:
 *  - long: one row per (date, model) with cost / tokens / requests columns;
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
  const src = text.replace(/^﻿/, "");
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
  "date" | "model" | "cost" | "tokens" | "promptTokens" | "completionTokens" | "requests";

export const ROLE_LABELS: Readonly<Record<ColumnRole, string>> = {
  date: "Date",
  model: "Model",
  cost: "Cost (USD)",
  tokens: "Total tokens",
  promptTokens: "Input / prompt tokens",
  completionTokens: "Output / completion tokens",
  requests: "Requests",
};

export type ColumnMap = Partial<Record<ColumnRole, number>>;

const norm = (h: string) =>
  h
    .toLowerCase()
    .replace(/[^a-z0-9$]+/g, " ")
    .trim();

/** Header tests, most specific first; each column gets at most one role. */
const RULES: readonly [ColumnRole, (h: string) => boolean][] = [
  ["promptTokens", (h) => /\b(prompt|input)\b/.test(h) && /token|^input$|^prompt$/.test(h)],
  [
    "completionTokens",
    (h) => /\b(completion|output)\b/.test(h) && /token|^output$|^completion$/.test(h),
  ],
  [
    "tokens",
    (h) =>
      /token/.test(h) && !/\b(prompt|input|completion|output|reasoning|cached|cache)\b/.test(h),
  ],
  ["requests", (h) => /\b(requests?|calls?|count|generations?)\b/.test(h) && !/token/.test(h)],
  [
    "cost",
    (h) =>
      /\b(spend|cost|usd|amount|price|credits?|usage)\b|\$/.test(h) && !/token|request/.test(h),
  ],
  ["date", (h) => /\b(date|day|time|timestamp|created|period|start|month|week)\b/.test(h)],
  ["model", (h) => /\b(model|slug|model id|model name)\b/.test(h)],
];

export function detectColumns(headers: readonly string[]): ColumnMap {
  const map: ColumnMap = {};
  const taken = new Set<number>();
  for (const [role, test] of RULES) {
    const index = headers.findIndex((h, i) => !taken.has(i) && test(norm(h)));
    if (index >= 0) {
      map[role] = index;
      taken.add(index);
    }
  }
  return map;
}

/** "$1,234.50", "1 234,5", "12.3k"? Only plain numbers with $ , and spaces are accepted. */
export function parseNumber(value: string | undefined): number | null {
  if (value == null) return null;
  const t = value
    .trim()
    .replace(/^\$|^USD\s*/i, "")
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
  cost: number | null;
  tokens: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  requests: number | null;
}

/** Long layout: one record per row. Rows without a model are skipped. */
export function toRecords(table: CsvTable, map: ColumnMap): UsageRecord[] {
  const get = (row: string[], role: ColumnRole) =>
    map[role] === undefined ? undefined : row[map[role] ?? -1];
  const out: UsageRecord[] = [];
  for (const row of table.rows) {
    const model = (get(row, "model") ?? "").trim();
    if (!model) continue;
    const promptTokens = parseNumber(get(row, "promptTokens"));
    const completionTokens = parseNumber(get(row, "completionTokens"));
    let tokens = parseNumber(get(row, "tokens"));
    if (tokens == null && (promptTokens != null || completionTokens != null))
      tokens = (promptTokens ?? 0) + (completionTokens ?? 0);
    out.push({
      date: parseDay(get(row, "date")),
      model,
      cost: parseNumber(get(row, "cost")),
      tokens,
      promptTokens,
      completionTokens,
      requests: parseNumber(get(row, "requests")),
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
