/**
 * Formatters for count-up tweens. A plain `compact()` jumps units mid-tween (999K -> 1.00M) and
 * changes width, which reads as jitter. These lock the target's unit and decimals for the whole
 * tween, so only digits change and every frame has the same shape as the final value.
 */
import { compact, compactUnit, integer } from "@/lib/analytics/format";

/** Mirrors `compact()` for the target value, then formats any value in that unit. */
export function lockedCompact(target: number, prefix = ""): (value: number) => string {
  if (!Number.isFinite(target)) return () => "–";
  const { size, suffix, digits } = compactUnit(target);
  return (v) => `${prefix}${(v / size).toFixed(digits)}${suffix}`;
}

/** Locked formatter for `usd()` targets of $1,000 or more; smaller amounts keep two decimals. */
export function lockedUsd(target: number): (value: number) => string {
  if (Math.round(Math.abs(target) * 100) / 100 >= 1000) return lockedCompact(target, "$");
  return (v) => `$${v.toFixed(2)}`;
}

/** Whole numbers with the site's fixed en-US grouping (matches `integer()`, SSR-stable). */
export const lockedInteger = (v: number) => integer(v);

/** Width in `ch` that fits every frame of a tween to `target` (digits are tabular). */
export function tweenWidth(target: number, format: (v: number) => string): number {
  return Math.max(format(target).length, format(0).length, compact(target).length);
}
