"use client";

import { scaleQuantize } from "d3-scale";
import { useState } from "react";

import { SEQUENTIAL } from "@/lib/viz/palette";

import { ChartTooltip, fmtDay, fmtFullDay, parseDay, tickIndices } from "./primitives";
import { useWidth } from "./useSize";

export interface HeatRow {
  key: string;
  label: string;
  values: readonly number[];
}

/**
 * Model x day heat matrix: one-hue sequential ramp on log10(tokens), a 1px surface gap between
 * cells, a scale legend, per-cell hover/focus. The accessible 2D twin of the 3D terrain.
 */
export function Heatmap({
  dates,
  rows,
  format,
  labelWidth = 170,
}: {
  dates: readonly string[];
  rows: readonly HeatRow[];
  format: (v: number) => string;
  labelWidth?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<{ r: number; c: number } | null>(null);
  const cellW = Math.max(2, (width - labelWidth - 8) / Math.max(1, dates.length));
  const cellH = 18;
  let max = 0;
  let min = Infinity;
  for (const row of rows)
    for (const v of row.values) {
      if (v > 0) {
        max = Math.max(max, v);
        min = Math.min(min, v);
      }
    }
  const lo = Number.isFinite(min) ? Math.log10(min) : 0;
  const hi = max > 0 ? Math.log10(max) : 1;
  const color = scaleQuantize<string>()
    .domain([lo, hi === lo ? lo + 1 : hi])
    .range([...SEQUENTIAL].map((_, i) => `var(--seq-${i})`));
  const height = rows.length * cellH + 34;
  const ticks = tickIndices(dates.length, Math.max(2, Math.floor((width - labelWidth) / 90)));
  const cell = active ? rows[active.r] : undefined;
  const cellValue = active && cell ? (cell.values[active.c] ?? 0) : 0;

  const move = (dr: number, dc: number) =>
    setActive((a) => {
      const base = a ?? { r: 0, c: dates.length - 1 };
      return {
        r: Math.max(0, Math.min(rows.length - 1, base.r + dr)),
        c: Math.max(0, Math.min(dates.length - 1, base.c + dc)),
      };
    });

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg
        data-chart
        width={width}
        height={height}
        role="presentation"
        className="chart-mark block"
        tabIndex={0}
        aria-label="Heat matrix of tokens by model and day. Arrow keys move between cells."
        onFocus={() => setActive((a) => a ?? { r: 0, c: dates.length - 1 })}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const moves: Record<string, [number, number]> = {
            ArrowUp: [-1, 0],
            ArrowDown: [1, 0],
            ArrowLeft: [0, -1],
            ArrowRight: [0, 1],
          };
          const m = moves[e.key];
          if (!m) return;
          e.preventDefault();
          move(m[0], m[1]);
        }}
      >
        {rows.map((row, r) => (
          <g key={row.key} transform={`translate(0,${r * cellH})`}>
            <text
              className="chart-label"
              x={labelWidth - 8}
              y={cellH / 2}
              dy="0.35em"
              textAnchor="end"
            >
              {row.label.length > 24 ? `${row.label.slice(0, 23)}…` : row.label}
            </text>
            {row.values.map((v, c) => (
              <rect
                key={c}
                x={labelWidth + c * cellW}
                width={Math.max(1, cellW - 1)}
                height={cellH - 1}
                fill={v > 0 ? color(Math.log10(v)) : "rgb(var(--c-surface-2))"}
                onPointerEnter={() => setActive({ r, c })}
              />
            ))}
          </g>
        ))}
        {active && (
          <rect
            x={labelWidth + active.c * cellW - 1}
            y={active.r * cellH - 1}
            width={cellW + 1}
            height={cellH + 1}
            fill="none"
            stroke="rgb(var(--c-ink))"
            strokeWidth={2}
            pointerEvents="none"
          />
        )}
        {ticks.map((t) => (
          <text
            key={t}
            className="chart-text"
            x={labelWidth + t * cellW + cellW / 2}
            y={rows.length * cellH + 14}
            textAnchor="middle"
          >
            {dates[t] ? fmtDay(parseDay(dates[t])) : ""}
          </text>
        ))}
        <g transform={`translate(${labelWidth},${rows.length * cellH + 22})`}>
          <text className="chart-text" x={0} y={9}>
            fewer
          </text>
          {SEQUENTIAL.map((_, i) => (
            <rect key={i} x={36 + i * 18} y={1} width={17} height={9} fill={`var(--seq-${i})`} />
          ))}
          <text className="chart-text" x={36 + SEQUENTIAL.length * 18 + 4} y={9}>
            more tokens (log scale)
          </text>
        </g>
      </svg>
      {active && cell && (
        <ChartTooltip
          x={labelWidth + active.c * cellW}
          y={active.r * cellH + 20}
          width={width}
          title={dates[active.c] ? fmtFullDay(parseDay(dates[active.c] ?? "")) : ""}
          rows={[
            {
              key: "v",
              label: cell.label,
              value: cellValue > 0 ? format(cellValue) : "not in top 50",
            },
          ]}
        />
      )}
    </div>
  );
}
