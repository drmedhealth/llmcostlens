/** Number formatting shared by charts, tables, exports and the AI summary. */

const UNITS: readonly [number, string][] = [
  [1e15, "Q"],
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

export interface CompactUnit {
  /** Divisor (1 for plain numbers). */
  size: number;
  suffix: string;
  /** Decimals after scaling. */
  digits: number;
}

/**
 * The unit and decimals `compact()` uses for a value. Rounds to three significant figures first
 * and moves up a unit when rounding reaches 1000 (999,999 -> 1.00M, not 1000K), so the unit is
 * chosen on the number actually shown.
 */
export function compactUnit(value: number): CompactUnit {
  const abs = Math.abs(value);
  const plain = abs >= 10 ? Math.round(abs) : Number(abs.toFixed(2));
  if (plain < 1000) return { size: 1, suffix: "", digits: plain >= 10 || abs === 0 ? 0 : 2 };
  for (let u = UNITS.length - 1; u >= 0; u--) {
    const [size, suffix] = UNITS[u] ?? [1, ""];
    const bigger = u > 0 ? UNITS[u - 1] : undefined;
    if (bigger && abs >= bigger[0]) continue;
    const rounded = Number((abs / size).toPrecision(3));
    if (rounded >= 1000 && bigger) continue;
    return { size, suffix, digits: rounded >= 100 ? 0 : rounded >= 10 ? 1 : 2 };
  }
  return { size: 1, suffix: "", digits: 0 };
}

/** Values from here up are shown in scientific notation (a quintillion has no unit here). */
const SCIENTIFIC_FROM = 999.5e15;

/** 1234 -> "1.23K", 4.64e12 -> "4.64T", 999_999 -> "1.00M". Three significant digits. */
export function compact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (value === 0) return "0";
  if (Math.abs(value) >= SCIENTIFIC_FROM) return value.toExponential(2).replace("e+", "e");
  const { size, suffix, digits } = compactUnit(value);
  const scaled = size === 1 ? value : Number((value / size).toPrecision(3));
  return `${scaled.toFixed(digits)}${suffix}`;
}

export function tokens(value: number | null | undefined): string {
  return value == null ? "–" : `${compact(value)} tokens`;
}

/** $0, $0.0042, $0.50, $12.34, $1.00K, $1.23M: never "$1000.00" or "$0.0". */
export function usd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (value === 0) return "$0";
  const abs = Math.abs(value);
  if (Math.round(abs * 100) / 100 >= 1000) return `$${compact(value)}`;
  if (Number(abs.toPrecision(2)) >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toPrecision(2)}`;
}

/**
 * Signed percentage capped for display: growth above +999% reads "> +999%" instead of a
 * seven-digit figure. Only the text is capped, never the number used for decisions.
 */
export function cappedSignedPct(value: number | null | undefined, cap = 9.99, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (value > cap) return `> ${signedPct(cap, 0)}`;
  return signedPct(value, digits);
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

const EASTERN = "America/New_York";
const easternParts = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN,
  day: "numeric",
  month: "short",
  hour: "numeric",
  timeZoneName: "short",
});

function eastern(ms: number): { day: string; hour: string; zone: string } {
  const parts = Object.fromEntries(easternParts.formatToParts(ms).map((p) => [p.type, p.value]));
  return {
    day: `${parts.day ?? ""} ${parts.month ?? ""}`,
    hour: `${parts.hour ?? ""} ${parts.dayPeriod ?? ""}`.trim(),
    zone: parts.timeZoneName ?? "ET",
  };
}

/**
 * The Eastern-time span of one UTC day, since OpenRouter's days run midnight to midnight UTC:
 * "2026-12-06" -> "5 Dec 7 PM – 6 Dec 7 PM EST" (EDT in summer).
 */
export function utcDayInEastern(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.slice(0, 10))) return "–";
  const start = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const a = eastern(start);
  const b = eastern(start + 86_400_000);
  return `${a.day} ${a.hour} – ${b.day} ${b.hour} ${b.zone}`;
}

/** Where a UTC day starts in Eastern time, short: "2026-12-06" -> "from 5 Dec, 7 PM EST". */
export function utcDayEasternStart(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.slice(0, 10))) return "–";
  const a = eastern(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`));
  return `from ${a.day}, ${a.hour} ${a.zone}`;
}

/** A timestamp in US Eastern time: "7 Dec, 7:02 AM EST". */
export function easternTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "–";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  })
    .format(ms)
    .replace(/^([A-Za-z]+) (\d+),/, "$2 $1,");
}
