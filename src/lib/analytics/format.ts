/** Number formatting shared by charts, tables, exports and the AI summary. */

const UNITS: readonly [number, string][] = [
  [1e15, "Q"],
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** 1234 -> "1.2K", 4.64e12 -> "4.64T". Three significant digits. */
export function compact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const abs = Math.abs(value);
  for (const [size, unit] of UNITS) {
    if (abs >= size) {
      const scaled = value / size;
      const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2;
      return `${scaled.toFixed(digits)}${unit}`;
    }
  }
  return abs >= 10 || abs === 0 ? value.toFixed(0) : value.toFixed(2);
}

export function tokens(value: number | null | undefined): string {
  return value == null ? "–" : `${compact(value)} tokens`;
}

export function usd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (Math.abs(value) >= 1000) return `$${compact(value)}`;
  if (Math.abs(value) >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toPrecision(2)}`;
}

/** 0.1234 -> "12.3%". */
export function pct(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${(value * 100).toFixed(digits)}%`;
}

/** Signed change: +12.3% / −4.0% (true minus sign). */
export function signedPct(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const text = `${Math.abs(value * 100).toFixed(digits)}%`;
  if (value > 0) return `+${text}`;
  if (value < 0) return `−${text}`;
  return text;
}

/** Share-point change: +1.2 pp. */
export function signedPoints(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const text = `${Math.abs(value * 100).toFixed(digits)} pp`;
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

export function integer(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return Math.round(value).toLocaleString("en-US");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-05" -> "5 Dec 2026" (UTC, locale-independent so SSR and client agree). */
export function longDate(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1] ?? ""} ${y}`;
}

/** "2026-12-05" -> "5 Dec". */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return m && d ? `${d} ${MONTHS[m - 1] ?? ""}` : iso;
}
