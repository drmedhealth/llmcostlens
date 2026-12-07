"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useState } from "react";

import { useWidth } from "./useSize";

export interface Multiple {
  key: string;
  label: string;
  color: string;
  values: readonly number[];
  /** Right-aligned headline under the title, e.g. "31.2% · +4.1% WoW". */
  stat: string;
}

/**
 * One small area chart per company (one SVG so it exports as a whole). Shared y-scale by default
 * so heights compare; "independent" shows each company's own shape. Area fill is a 10% wash
 * under a 2px line, per the mark spec.
 */
export function SmallMultiples({
  items,
  format,
}: {
  items: readonly Multiple[];
  format: (v: number) => string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [shared, setShared] = useState(true);
  const cols = width > 900 ? 4 : width > 560 ? 3 : 2;
  const gap = 14;
  const tileW = (width - gap * (cols - 1)) / cols;
  const tileH = 120;
  const plotTop = 34;
  const rows = Math.ceil(items.length / cols);
  const height = rows * (tileH + gap);
  let globalMax = 0;
  for (const it of items) for (const v of it.values) globalMax = Math.max(globalMax, v);

  return (
    <div ref={ref} className="w-full">
      <div className="mb-2 flex items-center gap-2 text-xs">
        <span className="font-mono text-muted uppercase">Y-scale</span>
        <button
          type="button"
          className="btn-outline btn-sm"
          aria-pressed={shared}
          onClick={() => setShared(true)}
        >
          Shared
        </button>
        <button
          type="button"
          className="btn-outline btn-sm"
          aria-pressed={!shared}
          onClick={() => setShared(false)}
        >
          Independent
        </button>
      </div>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        {items.map((it, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const max = shared ? globalMax : Math.max(...it.values, 0);
          const x = scaleLinear()
            .domain([0, Math.max(1, it.values.length - 1)])
            .range([0, tileW]);
          const y = scaleLinear()
            .domain([0, max || 1])
            .range([tileH - 4, plotTop]);
          const a =
            area<number>()
              .x((_, j) => x(j))
              .y0(tileH - 4)
              .y1((v) => y(v))
              .curve(curveMonotoneX)([...it.values]) ?? "";
          const l =
            line<number>()
              .x((_, j) => x(j))
              .y((v) => y(v))
              .curve(curveMonotoneX)([...it.values]) ?? "";
          return (
            <g key={it.key} transform={`translate(${col * (tileW + gap)},${row * (tileH + gap)})`}>
              <rect width={tileW} height={tileH} fill="none" stroke="rgb(var(--c-grid))" />
              <rect x={6} y={8} width={8} height={8} fill={it.color} />
              <text className="chart-label" x={20} y={16} fontWeight={600}>
                {it.label}
              </text>
              <text className="chart-text" x={tileW - 6} y={16} textAnchor="end">
                {it.stat}
              </text>
              <text className="chart-text" x={6} y={plotTop - 2}>
                {shared ? "" : `max ${format(max)}`}
              </text>
              <path d={a} fill={it.color} fillOpacity={0.12} />
              <path d={l} fill="none" stroke={it.color} strokeWidth={2} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
