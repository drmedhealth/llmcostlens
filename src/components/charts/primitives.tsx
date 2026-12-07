"use client";

import { utcFormat } from "d3-time-format";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface LegendItem {
  key: string;
  label: string;
  color: string;
  kind?: "rect" | "line";
}

/** Legend always present for 2+ series; the mark shape mirrors the chart (rect or line). */
export function Legend({ items, className }: { items: readonly LegendItem[]; className?: string }) {
  return (
    <ul
      className={cn("flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink", className)}
      aria-label="Legend"
    >
      {items.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-1.5">
          {item.kind === "line" ? (
            <span
              aria-hidden
              className="inline-block h-0.5 w-4"
              style={{ backgroundColor: item.color }}
            />
          ) : (
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-[1px]"
              style={{ backgroundColor: item.color }}
            />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export interface TooltipRow {
  key: string;
  label: string;
  value: string;
  color?: string;
}

/**
 * One tooltip for every series at a position. Values lead (strong), names follow; rows are keyed
 * with a short line in the series colour. Text is rendered as React text (never innerHTML).
 */
export function ChartTooltip({
  x,
  y,
  width,
  title,
  rows,
  footer,
}: {
  x: number;
  y: number;
  width: number;
  title: string;
  rows: readonly TooltipRow[];
  footer?: ReactNode;
}) {
  const flip = x > width - 230;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute z-20 w-[220px] rounded-xs border border-ink/80 bg-surface px-3 py-2 text-xs"
      style={{ left: flip ? x - 232 : x + 12, top: Math.max(0, y) }}
    >
      <p className="mb-1.5 font-mono text-[11px] text-muted">{title}</p>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-2">
            {row.color && (
              <span
                aria-hidden
                className="inline-block h-0.5 w-3 shrink-0"
                style={{ backgroundColor: row.color }}
              />
            )}
            <span className="num shrink-0 font-semibold text-ink">{row.value}</span>
            <span className="min-w-0 truncate text-muted">{row.label}</span>
          </li>
        ))}
      </ul>
      {footer && <div className="mt-1.5 border-t border-line/30 pt-1.5 text-muted">{footer}</div>}
    </div>
  );
}

export const fmtDay = utcFormat("%-d %b");
export const fmtMonth = utcFormat("%b %Y");
export const fmtFullDay = utcFormat("%a %-d %b %Y");

export function parseDay(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/**
 * Bar path with a 4px rounded data end and a square baseline end (dataviz mark spec).
 * Horizontal bars grow to the right from x0.
 */
export function hBarPath(x0: number, y: number, length: number, thickness: number, r = 4): string {
  const w = Math.max(0, length);
  const rr = Math.min(r, w, thickness / 2);
  return `M${x0},${y}H${x0 + w - rr}Q${x0 + w},${y} ${x0 + w},${y + rr}V${y + thickness - rr}Q${x0 + w},${y + thickness} ${x0 + w - rr},${y + thickness}H${x0}Z`;
}

/** Vertical column from baseline `y0` up by `length`. */
export function vBarPath(x: number, y0: number, length: number, thickness: number, r = 4): string {
  const h = Math.max(0, length);
  const rr = Math.min(r, h, thickness / 2);
  return `M${x},${y0}V${y0 - h + rr}Q${x},${y0 - h} ${x + rr},${y0 - h}H${x + thickness - rr}Q${x + thickness},${y0 - h} ${x + thickness},${y0 - h + rr}V${y0}Z`;
}

/** Evenly spaced tick indices (at most `count`) across [0, n). */
export function tickIndices(n: number, count: number): number[] {
  if (n <= 0) return [];
  if (n <= count) return Array.from({ length: n }, (_, i) => i);
  const step = (n - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(i * step));
}
