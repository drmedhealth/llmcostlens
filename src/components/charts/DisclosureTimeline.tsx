"use client";

import { scaleLog, scaleUtc } from "d3-scale";
import { line } from "d3-shape";
import { useState } from "react";

import { ChartTooltip, fmtMonth, parseDay } from "./primitives";
import { useWidth } from "./useSize";

export type MarkerShape = "circle" | "square" | "triangle" | "diamond" | "cross";

export interface TimelinePoint {
  key: string;
  date: string;
  value: number;
  /** Filled = average over a period; hollow = instantaneous rate (may be a peak). */
  hollow: boolean;
  tooltip: { label: string; value: string }[];
}

export interface TimelineSeries {
  key: string;
  label: string;
  color: string;
  shape: MarkerShape;
  points: TimelinePoint[];
}

const M = { top: 14, right: 150, bottom: 28, left: 64 };

export function markerPath(shape: MarkerShape, cx: number, cy: number, r = 5.5): string {
  switch (shape) {
    case "square":
      return `M${cx - r},${cy - r}H${cx + r}V${cy + r}H${cx - r}Z`;
    case "triangle":
      return `M${cx},${cy - r - 1}L${cx + r + 1},${cy + r}L${cx - r - 1},${cy + r}Z`;
    case "diamond":
      return `M${cx},${cy - r - 1.5}L${cx + r + 1.5},${cy}L${cx},${cy + r + 1.5}L${cx - r - 1.5},${cy}Z`;
    case "cross":
      return `M${cx - r},${cy - r}L${cx + r},${cy + r}M${cx - r},${cy + r}L${cx + r},${cy - r}`;
    default:
      return `M${cx - r},${cy}A${r},${r} 0 1,0 ${cx + r},${cy}A${r},${r} 0 1,0 ${cx - r},${cy}Z`;
  }
}

/**
 * Log-scale time chart of disclosed volumes. One line per series (company + scope): lines never
 * join different scopes. Marker shape encodes scope, fill encodes average vs instantaneous rate,
 * colour encodes company, and every series is direct-labelled at its last point.
 */
export function DisclosureTimeline({
  series,
  format,
  height = 460,
}: {
  series: readonly TimelineSeries[];
  format: (v: number) => string;
  height?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<{ s: TimelineSeries; p: TimelinePoint } | null>(null);
  const innerW = Math.max(80, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const all = series.flatMap((s) => s.points);
  const dates = all.map((p) => p.date).sort();
  const values = all.map((p) => p.value).filter((v) => v > 0);
  const x = scaleUtc()
    .domain([parseDay(dates[0] ?? "2024-01-01"), parseDay(dates[dates.length - 1] ?? "2027-01-01")])
    .range([0, innerW])
    .nice();
  const y = scaleLog()
    .domain([Math.min(...values, 1e9) / 2, Math.max(...values, 1e12) * 2])
    .range([innerH, 0])
    .nice();
  const gen = line<TimelinePoint>()
    .x((p) => x(parseDay(p.date)))
    .y((p) => y(p.value));
  const yTicks = y.ticks().filter((t) => Math.log10(t) % 1 === 0);
  // Direct labels: nudge apart vertically so they do not collide.
  const labels = series
    .map((s) => {
      const last = s.points[s.points.length - 1];
      return last ? { s, x: x(parseDay(last.date)), y: y(last.value) } : null;
    })
    .filter((l): l is { s: TimelineSeries; x: number; y: number } => l !== null)
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) {
    const prev = labels[i - 1];
    const cur = labels[i];
    if (prev && cur && cur.y - prev.y < 12 && Math.abs(cur.x - prev.x) < 140) cur.y = prev.y + 12;
  }
  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <g transform={`translate(${M.left},${M.top})`}>
          {yTicks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line className="chart-grid" x2={innerW} />
              <text className="chart-text" x={-6} dy="0.32em" textAnchor="end">
                {format(t)}
              </text>
            </g>
          ))}
          {x.ticks(Math.max(2, Math.floor(innerW / 110))).map((t) => (
            <text
              key={t.toISOString()}
              className="chart-text"
              x={x(t)}
              y={innerH + 18}
              textAnchor="middle"
            >
              {fmtMonth(t)}
            </text>
          ))}
          <line className="chart-axis" y1={innerH} y2={innerH} x2={innerW} />
          {series.map((s) =>
            s.points.length > 1 ? (
              <path
                key={`l-${s.key}`}
                d={gen(s.points) ?? ""}
                fill="none"
                stroke={s.color}
                strokeWidth={1.5}
                strokeOpacity={0.8}
              />
            ) : null,
          )}
          {series.map((s) =>
            s.points.map((p) => {
              const cx = x(parseDay(p.date));
              const cy = y(p.value);
              const cross = s.shape === "cross";
              return (
                <path
                  key={`${s.key}-${p.key}`}
                  d={markerPath(s.shape, cx, cy)}
                  fill={cross || p.hollow ? "rgb(var(--c-surface))" : s.color}
                  stroke={cross || p.hollow ? s.color : "rgb(var(--c-surface))"}
                  strokeWidth={cross || p.hollow ? 2 : 1.5}
                  tabIndex={0}
                  className="chart-mark"
                  role="img"
                  aria-label={`${s.label}, ${p.date}: ${format(p.value)} tokens a day`}
                  onPointerEnter={() => setActive({ s, p })}
                  onFocus={() => setActive({ s, p })}
                  onBlur={() => setActive(null)}
                />
              );
            }),
          )}
          {labels.map((l) => (
            <text key={`t-${l.s.key}`} className="chart-text" x={l.x + 9} y={l.y} dy="0.32em">
              {l.s.label.length > 22 ? `${l.s.label.slice(0, 21)}…` : l.s.label}
            </text>
          ))}
        </g>
      </svg>
      {active && (
        <ChartTooltip
          x={M.left + x(parseDay(active.p.date))}
          y={M.top + y(active.p.value)}
          width={width}
          title={`${active.s.label} · ${active.p.date}`}
          rows={[
            {
              key: "v",
              label: "tokens per day",
              value: format(active.p.value),
              color: active.s.color,
            },
            ...active.p.tooltip.map((t, i) => ({ key: `t${i}`, label: t.label, value: t.value })),
          ]}
        />
      )}
    </div>
  );
}
