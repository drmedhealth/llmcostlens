import { WINDOW_CHOICES, type WindowChoice } from "@/stores/settingsStore";

/**
 * Shareable view state in the URL query. `w` = window (7, 30, 90, 365, all), `company` = company
 * filter, `merge` = merge variants (1 or 0), `m` = selected models (comma-separated, owned by
 * the page that selects models). Other parameters (for example `c` on /companies) are kept.
 */
export interface ViewQuery {
  window?: WindowChoice;
  company?: string;
  merge?: boolean;
  models?: string[];
}

const COMPANY_ID = /^[a-z0-9][a-z0-9._~-]{0,63}$/i;

export function parseViewQuery(search: string): ViewQuery {
  const params = new URLSearchParams(search);
  const out: ViewQuery = {};
  const w = params.get("w");
  if (w && (WINDOW_CHOICES as readonly string[]).includes(w)) out.window = w as WindowChoice;
  const company = params.get("company");
  if (company && COMPANY_ID.test(company)) out.company = company.toLowerCase();
  const merge = params.get("merge");
  if (merge === "1" || merge === "0") out.merge = merge === "1";
  const m = params.get("m");
  if (m)
    out.models = m
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  return out;
}

/**
 * Returns `search` with the view parameters set from `state` (leading "?" included, or "" when
 * empty). Page parameters keep their order and the view parameters follow in a fixed order, so the
 * same state always gives the same URL.
 */
export function withViewQuery(
  search: string,
  state: { window: WindowChoice; company: string; merge: boolean; models?: readonly string[] },
): string {
  const params = new URLSearchParams(search);
  for (const key of ["w", "company", "merge"]) params.delete(key);
  // Page-owned parameters (such as `m` or `c`) come first, then the view parameters.
  const next = new URLSearchParams();
  for (const [k, v] of params) if (k !== "m" || !state.models) next.append(k, v);
  if (state.models && state.models.length > 0) next.set("m", state.models.join(","));
  next.set("w", state.window);
  if (state.company !== "all") next.set("company", state.company);
  next.set("merge", state.merge ? "1" : "0");
  // Commas and slashes in model lists stay readable (both are legal in a query).
  const text = next.toString().replace(/%2C/gi, ",").replace(/%2F/gi, "/");
  return text ? `?${text}` : "";
}
