"use client";

import { scaleLog, scaleSqrt } from "d3-scale";
import { motion } from "framer-motion";
import { useMemo, useState, type PointerEvent } from "react";

import { median } from "@/lib/analytics/stats";

import { ChartTooltip, type TooltipRow } from "./primitives";
import { useWidth } from "./useSize";

export interface ScatterPoint {
  key: string;
  label: string;
  x: number;
  y: number;
  size: number;
  color: string;
  highlighted: boolean;
  rows: TooltipRow[];
}

const M = { top: 16, right: 20, bottom: 40, left: 60 };

/**
 * Log-log bubble scatter with median quadrant lines and quadrant labels. Hover uses a
 * nearest-point search (the pointer only has to be closest, not dead-centre); arrow keys step
 * through points in x order. Non-highlighted points are neutral grey (all-pairs colour cap).
 */
export function ScatterChart({
  points,
  xLabel,
  yLabel,
  xFormat,
  yFormat,
  height = 420,
  quadrants,
}: {
  points: readonly ScatterPoint[];
  xLabel: string;
  yLabel: string;
  xFormat: (v: number) => string;
  yFormat: (v: number) => string;
  height?: number;
  quadrants: { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const innerW = Math.max(60, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const valid = useMemo(() => points.filter((p) => p.x > 0 && p.y > 0), [points]);
  const sorted = useMemo(() => [...valid].sort((a, b) => a.x - b.x), [valid]);

  const xs = valid.map((p) => p.x);
  const ys = valid.map((p) => p.y);
  const x = scaleLog()
    .domain([(xs.length ? Math.min(...xs) : 0.1) * 0.7, (xs.length ? Math.max(...xs) : 10) * 1.4])
    .range([0, innerW])
    .nice();
  const y = scaleLog()
    .domain([(ys.length ? Math.min(...ys) : 1e6) * 0.6, (ys.length ? Math.max(...ys) : 1e9) * 1.6])
    .range([innerH, 0])
    .nice();
  const r = scaleSqrt()
    .domain([0, Math.max(...valid.map((p) => p.size), 1)])
    .range([4, 26]);
  // Direct labels for the biggest highlighted dots, skipping any that would collide.
  const labelled: { p: ScatterPoint; lx: number; ly: number }[] = [];
  for (const p of [...valid].filter((q) => q.highlighted).sort((a, b) => b.size - a.size)) {
    if (labelled.length >= 4) break;
    const lx = x(p.x) + r(p.size) + 4;
    const ly = y(p.y);
    if (lx + 110 > innerW) continue;
    if (labelled.some((l) => Math.abs(l.ly - ly) < 14 && Math.abs(l.lx - lx) < 130)) continue;
    labelled.push({ p, lx, ly });
  }
  const mx = median(xs);
  const my = median(ys);

  const onMove = (event: PointerEvent<SVGRectElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    let best = -1;
    let bestD = Infinity;
    sorted.forEach((p, i) => {
      const d = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setActive(best >= 0 && bestD < 60 ** 2 ? best : null);
  };

  const current = active !== null ? sorted[active] : undefined;
  // Log axes: label powers of ten only, so ticks stay sparse and readable.
  const decade = (t: number) => Math.abs(Math.log10(t) - Math.round(Math.log10(t))) < 1e-9;
  const xTicks = x.ticks(8).filter(decade);
  const yTicks = y.ticks(8).filter(decade);

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <g transform={`translate(${M.left},${M.top})`}>
          {xTicks.map((t) => (
            <g key={`x${t}`} transform={`translate(${x(t)},0)`}>
              <line className="chart-grid" y2={innerH} />
              <text className="chart-text" y={innerH + 14} textAnchor="middle">
                {xFormat(t)}
              </text>
            </g>
          ))}
          {yTicks.map((t) => (
            <g key={`y${t}`} transform={`translate(0,${y(t)})`}>
              <line className="chart-grid" x2={innerW} />
              <text className="chart-text" x={-6} dy="0.32em" textAnchor="end">
                {yFormat(t)}
              </text>
            </g>
          ))}
          {mx > 0 && (
            <line
              x1={x(mx)}
              x2={x(mx)}
              y2={innerH}
              stroke="rgb(var(--c-ink))"
              strokeOpacity={0.5}
            />
          )}
          {my > 0 && (
            <line
              y1={y(my)}
              y2={y(my)}
              x2={innerW}
              stroke="rgb(var(--c-ink))"
              strokeOpacity={0.5}
            />
          )}
          <text className="chart-text" x={6} y={12}>
            {quadrants.topLeft}
          </text>
          <text className="chart-text" x={innerW - 6} y={12} textAnchor="end">
            {quadrants.topRight}
          </text>
          <text className="chart-text" x={6} y={innerH - 8}>
            {quadrants.bottomLeft}
          </text>
          <text className="chart-text" x={innerW - 6} y={innerH - 8} textAnchor="end">
            {quadrants.bottomRight}
          </text>
          {[...sorted]
            .map((p, i) => ({ p, i }))
            .sort(
              (a, b) => Number(a.p.highlighted) - Number(b.p.highlighted) || b.p.size - a.p.size,
            )
            .map(({ p, i }) => (
              <motion.circle
                key={p.key}
                initial={false}
                animate={{ cx: x(p.x), cy: y(p.y), r: r(p.size) }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                fill={p.highlighted ? p.color : "var(--series-other)"}
                fillOpacity={p.highlighted ? 0.85 : 0.45}
                stroke="rgb(var(--c-surface))"
                strokeWidth={2}
                className={active === i ? "chart-mark" : undefined}
                style={active === i ? { stroke: "rgb(var(--c-ink))" } : undefined}
              />
            ))}
          {labelled.map(({ p, lx, ly }) => (
            <text key={`l${p.key}`} className="chart-label" x={lx} y={ly} dy="0.35em">
              {p.label.length > 20 ? `${p.label.slice(0, 19)}…` : p.label}
            </text>
          ))}
          <line className="chart-axis" y1={innerH} y2={innerH} x2={innerW} />
          <line className="chart-axis" y2={innerH} />
          <text className="chart-text" x={innerW / 2} y={innerH + 32} textAnchor="middle">
            {xLabel}
          </text>
          <text
            className="chart-text"
            transform={`translate(${-48},${innerH / 2}) rotate(-90)`}
            textAnchor="middle"
          >
            {yLabel}
          </text>
          <rect
            width={innerW}
            height={innerH}
            fill="transparent"
            tabIndex={0}
            className="chart-mark"
            role="slider"
            aria-label="Scatter plot. Use left and right arrow keys to step through models by price."
            aria-valuemin={0}
            aria-valuemax={Math.max(0, sorted.length - 1)}
            aria-valuenow={active ?? 0}
            aria-valuetext={current?.label ?? sorted[0]?.label ?? "No models"}
            onPointerMove={onMove}
            onFocus={() => setActive((a) => a ?? 0)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              setActive((a) =>
                Math.max(
                  0,
                  Math.min(sorted.length - 1, (a ?? 0) + (e.key === "ArrowLeft" ? -1 : 1)),
                ),
              );
            }}
          />
        </g>
      </svg>
      {current && (
        <ChartTooltip
          x={M.left + x(current.x)}
          y={M.top + y(current.y) - 20}
          width={width}
          title={current.label}
          rows={current.rows}
        />
      )}
    </div>
  );
}
