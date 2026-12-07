/**
 * Formatters for count-up tweens. A plain `compact()` jumps units mid-tween (999K -> 1.00M) and
 * changes width, which reads as jitter. These lock the target's unit and decimals for the whole
 * tween, so only digits change and every frame has the same shape as the final value.
 */
import { compact, integer } from "@/lib/analytics/format";

const UNITS: readonly [number, string][] = [
  [1e15, "Q"],
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** Mirrors `compact()` for the target value, then formats any value in that unit. */
export function lockedCompact(target: number, prefix = ""): (value: number) => string {
  if (!Number.isFinite(target)) return () => "–";
  const abs = Math.abs(target);
  const unit = UNITS.find(([size]) => abs >= size);
  if (!unit) {
    const digits = abs >= 10 || abs === 0 ? 0 : 2;
    return (v) => `${prefix}${v.toFixed(digits)}`;
  }
  const [size, suffix] = unit;
  const scaled = Math.abs(target / size);
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return (v) => `${prefix}${(v / size).toFixed(digits)}${suffix}`;
}

/** Locked formatter for `usd()` targets of $1,000 or more; smaller amounts keep two decimals. */
export function lockedUsd(target: number): (value: number) => string {
  if (Math.abs(target) >= 1000) return lockedCompact(target, "$");
  return (v) => `$${v.toFixed(2)}`;
}

/** Whole numbers with the site's fixed en-US grouping (matches `integer()`, SSR-stable). */
export const lockedInteger = (v: number) => integer(v);

/** Width in `ch` that fits every frame of a tween to `target` (digits are tabular). */
export function tweenWidth(target: number, format: (v: number) => string): number {
  return Math.max(format(target).length, format(0).length, compact(target).length);
}
