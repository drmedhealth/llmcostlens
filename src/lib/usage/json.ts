import type { CostUnit, CsvTable } from "./csv";

/**
 * Turns a usage JSON export into a table for the same column detection as CSV:
 *  - OpenRouter `GET /api/v1/activity`: `{ data: [ { date, model, usage, ... } ] }`;
 *  - OpenAI organization usage / costs: `{ data: [ { start_time, results: [ ... ] } ] }`;
 *  - Anthropic usage / cost reports: `{ data: [ { starting_at, results: [ ... ] } ] }`;
 *  - any array of flat or nested objects (LiteLLM, Langfuse, your own logs).
 * Nested objects flatten to dotted keys ("amount.value"). Bucket start times are copied onto
 * each result as `bucket_start`. Anthropic's two cache-write fields are also summed into
 * `cache_creation_input_tokens`.
 */

export interface JsonImport {
  table: CsvTable;
  /** Set when the shape tells us the cost unit (Anthropic cost reports are in cents). */
  costUnit?: CostUnit;
  /** A short name for the recognised shape, shown to the user. */
  shape: string;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const MAX_ROWS = 200_000;

function flatten(o: Obj, prefix = "", out: Obj = {}): Obj {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isObj(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

/** The first array of objects found breadth-first, at most three levels down. */
function findRows(root: unknown): Obj[] | null {
  let level: unknown[] = [root];
  for (let depth = 0; depth < 4 && level.length; depth++) {
    const next: unknown[] = [];
    for (const v of level) {
      if (Array.isArray(v) && v.length > 0 && v.every(isObj)) return v;
      if (isObj(v)) next.push(...Object.values(v));
    }
    level = next;
  }
  return null;
}

const BUCKET_START = ["start_time", "starting_at", "start", "bucket_start", "date"];

/** Bucketed reports: each bucket's results inherit the bucket's start. */
function unbucket(rows: Obj[]): { rows: Obj[]; bucketed: boolean } {
  const bucketed = rows.some((r) => Array.isArray(r.results));
  if (!bucketed) return { rows, bucketed };
  const out: Obj[] = [];
  for (const b of rows) {
    const startKey = BUCKET_START.find((k) => b[k] != null);
    const start = startKey ? b[startKey] : null;
    const results = Array.isArray(b.results) ? b.results.filter(isObj) : [];
    for (const r of results) out.push({ bucket_start: start, ...r });
  }
  return { rows: out, bucketed };
}

const cell = (v: unknown): string => {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(cell).join(", ");
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
};

/** Throws a readable error when the text is not JSON or holds no rows. */
export function jsonToTable(text: string): JsonImport {
  const src = text.replace(/^\uFEFF/, "");
  let root: unknown;
  try {
    root = JSON.parse(src);
  } catch {
    // JSON Lines: one object per line.
    const lines = src
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    try {
      root = lines.map((l) => JSON.parse(l) as unknown);
    } catch {
      throw new Error("That file is not valid JSON.");
    }
  }
  const found = findRows(root);
  if (!found) throw new Error("No list of usage rows was found in that JSON file.");
  const { rows: raw, bucketed } = unbucket(found);
  const flat = raw.slice(0, MAX_ROWS).map((r) => {
    const f = flatten(r);
    const w5 = Number(f["cache_creation.ephemeral_5m_input_tokens"]);
    const w1 = Number(f["cache_creation.ephemeral_1h_input_tokens"]);
    if (Number.isFinite(w5) || Number.isFinite(w1))
      f.cache_creation_input_tokens =
        (Number.isFinite(w5) ? w5 : 0) + (Number.isFinite(w1) ? w1 : 0);
    return f;
  });
  const headers: string[] = [];
  const seen = new Set<string>();
  for (const r of flat)
    for (const k of Object.keys(r))
      if (!seen.has(k)) {
        seen.add(k);
        headers.push(k);
      }
  const table: CsvTable = { headers, rows: flat.map((r) => headers.map((h) => cell(r[h]))) };

  const has = (k: string) => seen.has(k);
  if (has("model_permaslug") || has("byok_usage_inference"))
    return { table, shape: "OpenRouter activity" };
  if (bucketed && has("cost_type") && has("amount") && has("currency"))
    // Anthropic cost reports give "amount" as a decimal string in cents.
    return { table, costUnit: "cents", shape: "Anthropic cost report" };
  if (bucketed && has("uncached_input_tokens")) return { table, shape: "Anthropic usage report" };
  if (bucketed && has("amount.value")) return { table, shape: "OpenAI costs" };
  if (bucketed && has("num_model_requests")) return { table, shape: "OpenAI usage" };
  return { table, shape: bucketed ? "Bucketed report" : "JSON rows" };
}

export const looksLikeJson = (name: string, text: string) =>
  /\.(json|jsonl|ndjson)$/i.test(name) || /^\s*[[{]/.test(text.replace(/^\uFEFF/, ""));
