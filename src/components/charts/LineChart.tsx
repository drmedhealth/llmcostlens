"use client";

import { scaleLinear, scaleLog } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { motion } from "framer-motion";
import { useState, type KeyboardEvent, type PointerEvent } from "react";

import { estimateTextWidth, placeLabels } from "@/lib/viz/labels";

import { ChartTooltip, fmtDay, fmtFullDay, parseDay, tickIndices } from "./primitives";
import { useWidth } from "./useSize";

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: readonly (number | null)[];
  /** Projection lines are dashed (reads as "not observed"). */
  dashed?: boolean;
  width?: number;
}

export interface Band {
  label: string;
  color: string;
  lower: readonly (number | null)[];
  upper: readonly (number | null)[];
}

export interface Zone {
  from: number;
  to: number;
  label: string;
  color: string;
}

export interface Annotation {
  index: number;
  label: string;
  /** Marker style: launch/peak (default, accent square) or retire (outlined square). */
  kind?: "event" | "retire";
}

/** Vertical shaded span (e.g. a changepoint regime). Solid fill, alternating tones. */
export interface Region {
  from: number;
  to: number;
  label: string;
  /** 0 or 1: alternating solid tones so neighbouring regimes read apart. */
  tone: 0 | 1;
}

/** Annotated point (e.g. an anomaly) drawn on a series. */
export interface PointMark {
  index: number;
  value: number;
  label: string;
  direction: "up" | "down";
}

const M = { top: 12, right: 16, bottom: 24, left: 52 };
/** Annotation labels: font size (matches .chart-text) and how many rows they may stack in. */
const NOTE_FONT = 10.5;
const NOTE_LANES = 3;
const NOTE_ROW = 12;
/** First label row sits just under the marker squares. */
const NOTE_TOP = 13;

/**
 * Regular log-axis ticks: powers of ten when the domain spans 2+ decades, else a 1-2-5 sequence
 * (never d3's 1..9 ladder thinned by index, which printed 800, 400, 90, 50, 10).
 */
export function logTicks(lo: number, hi: number): number[] {
  if (!(lo > 0) || !(hi > lo)) return [];
  const e0 = Math.floor(Math.log10(lo));
  const e1 = Math.ceil(Math.log10(hi));
  const inRange = (v: number) => v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9);
  const decades: number[] = [];
  for (let e = e0; e <= e1; e++) decades.push(10 ** e);
  const major = decades.filter(inRange);
  if (major.length >= 3) {
    const stride = Math.ceil(major.length / 6);
    return major.filter((_, i) => i % stride === 0);
  }
  const steps = [1, 2, 5];
  const out: number[] = [];
  for (const d of decades) for (const m of steps) if (inRange(d * m)) out.push(d * m);
  return out.length >= 2 ? out : major;
}

/** Canvas-coloured outline behind label text so it stays legible over lines and marks. */
const HALO = {
  stroke: "rgb(var(--c-surface))",
  strokeWidth: 3,
  strokeLinejoin: "round",
  paintOrder: "stroke",
} as const;

/**
 * Multi-line time chart with optional prediction band, horizontal reading zones and date
 * annotations. One y-axis only. Crosshair + one tooltip for every series; arrow keys move it.
 */
export function LineChart({
  dates,
  series,
  band,
  zones = [],
  annotations = [],
  height = 280,
  yFormat,
  yDomain,
  log = false,
  regions = [],
  points = [],
  xLabel,
  baseline,
}: {
  dates: readonly string[];
  series: readonly LineSeries[];
  band?: Band;
  zones?: readonly Zone[];
  annotations?: readonly Annotation[];
  height?: number;
  yFormat: (v: number) => string;
  yDomain?: [number, number];
  /** Log y-scale (values <= 0 are not drawn). */
  log?: boolean;
  regions?: readonly Region[];
  points?: readonly PointMark[];
  /** Axis and tooltip label for index i, when x is not a date (e.g. "Day 12"). */
  xLabel?: (i: number) => string;
  /** Draws a solid reference line at this y value (e.g. 0 for a gap chart). */
  baseline?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [cursor, setCursor] = useState<number | null>(null);
  const n = dates.length;
  const innerW = Math.max(10, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;

  let max = 0;
  let minPos = Number.POSITIVE_INFINITY;
  for (const s of series)
    for (const v of s.values) {
      if (v != null && v > max) max = v;
      if (v != null && v > 0 && v < minPos) minPos = v;
    }
  if (band) for (const v of band.upper) if (v != null && v > max) max = v;
  for (const z of zones) max = Math.max(max, Math.min(z.to, max * 1.05 || z.to));
  const domain = yDomain ?? [0, max * 1.08 || 1];
  const x = scaleLinear()
    .domain([0, Math.max(1, n - 1)])
    .range([0, innerW]);
  const y = log
    ? scaleLog()
        .domain([Number.isFinite(minPos) ? minPos * 0.8 : 1, Math.max(max * 1.25, 10)])
        .range([innerH, 0])
        .nice()
    : scaleLinear().domain(domain).range([innerH, 0]).nice();
  const defined = (v: number | null) => v != null && Number.isFinite(v) && (!log || v > 0);
  const labelAt = (i: number) =>
    xLabel ? xLabel(i) : dates[i] ? fmtDay(parseDay(dates[i] ?? "")) : "";

  const lineGen = line<number | null>()
    .defined(defined)
    .x((_, i) => x(i))
    .y((v) => y(v ?? 0))
    .curve(curveMonotoneX);
  const bandPath = band
    ? (area<number>()
        .defined((_, i) => band.lower[i] != null && band.upper[i] != null)
        .x((_, i) => x(i))
        .y0((_, i) => y(band.lower[i] ?? 0))
        .y1((_, i) => y(band.upper[i] ?? 0))
        .curve(curveMonotoneX)(dates.map(() => 0)) ?? "")
    : "";

  const move = (event: PointerEvent<SVGRectElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setCursor(Math.max(0, Math.min(n - 1, Math.round(x.invert(event.clientX - rect.left)))));
  };
  const key = (event: KeyboardEvent<SVGRectElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    setCursor((c) => {
      if (event.key === "Home") return 0;
      if (event.key === "End") return n - 1;
      const base = c ?? n - 1;
      return Math.max(0, Math.min(n - 1, base + (event.key === "ArrowLeft" ? -1 : 1)));
    });
  };

  const ticks = tickIndices(n, Math.max(2, Math.floor(innerW / 90)));
  // Launch/retire labels: greedy rows by measured extent; the rest become numbered markers
  // listed under the chart, so no two labels ever overlap.
  const placements = placeLabels(
    annotations.map((a) => ({ x: x(a.index), width: estimateTextWidth(a.label, NOTE_FONT) })),
    { lanes: NOTE_LANES, bound: innerW },
  );
  let overflowCount = 0;
  const notes = annotations.map((a, i) => {
    const p = placements[i];
    const number = p && p.lane === null ? ++overflowCount : null;
    return { a, p, number };
  });
  const [d0, d1] = y.domain() as [number, number];
  const yTicks = log ? logTicks(d0, d1) : y.ticks(4);

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setCursor(null)}>
      <svg
        data-chart
        width={width}
        height={height}
        className="block overflow-visible"
        role="presentation"
      >
        <g transform={`translate(${M.left},${M.top})`}>
          {regions.map((r) => (
            <g key={`${r.from}-${r.label}`}>
              <rect
                x={x(r.from)}
                width={Math.max(1, x(r.to) - x(r.from))}
                height={innerH}
                fill={r.tone === 0 ? "rgb(var(--c-surface-2))" : "rgb(var(--c-surface))"}
              />
              {x(r.to) - x(r.from) > 70 && (
                <text className="chart-text" x={x(r.from) + 4} y={innerH - 6}>
                  {r.label}
                </text>
              )}
            </g>
          ))}
          {zones.map((z) => {
            const top = y(Math.min(z.to, d1));
            const bottom = y(Math.max(z.from, d0));
            if (bottom <= top) return null;
            return (
              <g key={z.label}>
                <rect x={0} width={innerW} y={top} height={bottom - top} fill={z.color} />
                <text className="chart-text" x={innerW - 4} y={top + 12} textAnchor="end">
                  {z.label}
                </text>
              </g>
            );
          })}
          {yTicks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line className="chart-grid" x2={innerW} />
              <text className="chart-text" x={-6} dy="0.32em" textAnchor="end">
                {yFormat(t)}
              </text>
            </g>
          ))}
          {band && <path d={bandPath} fill={band.color} fillOpacity={0.16} />}
          {notes.map(({ a, number }) => (
            <g key={`${a.index}-${a.label}`} transform={`translate(${x(a.index)},0)`}>
              <line y2={innerH} stroke="rgb(var(--c-line))" strokeWidth={1} />
              <rect
                x={-1}
                y={-1}
                width={6}
                height={6}
                fill={a.kind === "retire" ? "rgb(var(--c-surface))" : "rgb(var(--c-accent))"}
                stroke="rgb(var(--c-ink))"
                strokeWidth={a.kind === "retire" ? 1.5 : 0.8}
              />
              {number !== null && (
                <text className="chart-text" x={2} y={-3} textAnchor="middle" {...HALO}>
                  {number}
                </text>
              )}
            </g>
          ))}
          {series.map((s) => {
            const d = lineGen([...s.values]) ?? "";
            return (
              <motion.path
                key={s.key}
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width ?? 2}
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dashed ? "5 4" : undefined}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1, d }}
                transition={{ duration: 0.8, ease: "easeOut" }}
              />
            );
          })}
          {/* Labels last, over marker lines and series, each on a canvas-coloured halo. */}
          {notes.map(({ a, p, number }) =>
            number !== null || !p ? null : (
              <text
                key={`l-${a.index}-${a.label}`}
                className="chart-text"
                x={p.left}
                y={NOTE_TOP + (p.lane ?? 0) * NOTE_ROW}
                dy="0.32em"
                {...HALO}
              >
                {a.label}
              </text>
            ),
          )}
          {baseline !== undefined && (
            <line
              x2={innerW}
              y1={y(baseline)}
              y2={y(baseline)}
              stroke="rgb(var(--c-ink))"
              strokeWidth={1}
            />
          )}
          {points.map((p) => {
            const cx = x(p.index);
            const cy = y(p.value);
            if (!Number.isFinite(cy)) return null;
            const d =
              p.direction === "up"
                ? `M${cx},${cy - 7}L${cx + 6},${cy + 4}L${cx - 6},${cy + 4}Z`
                : `M${cx},${cy + 7}L${cx + 6},${cy - 4}L${cx - 6},${cy - 4}Z`;
            return (
              <g key={`${p.index}-${p.label}`}>
                <path
                  d={d}
                  fill="rgb(var(--c-flare))"
                  stroke="rgb(var(--c-surface))"
                  strokeWidth={2}
                  paintOrder="stroke"
                >
                  <title>{p.label}</title>
                </path>
              </g>
            );
          })}
          <line className="chart-axis" y1={innerH} y2={innerH} x2={innerW} />
          {ticks.map((t) => (
            <text key={t} className="chart-text" x={x(t)} y={innerH + 16} textAnchor="middle">
              {labelAt(t)}
            </text>
          ))}
          {cursor !== null && (
            <g>
              <line
                x1={x(cursor)}
                x2={x(cursor)}
                y2={innerH}
                stroke="rgb(var(--c-ink))"
                strokeWidth={1}
              />
              {series.map((s) => {
                const v = s.values[cursor] ?? null;
                return v == null || !defined(v) ? null : (
                  <circle
                    key={s.key}
                    cx={x(cursor)}
                    cy={y(v)}
                    r={4}
                    fill={s.color}
                    stroke="rgb(var(--c-surface))"
                    strokeWidth={2}
                  />
                );
              })}
            </g>
          )}
          <rect
            width={innerW}
            height={innerH}
            fill="transparent"
            tabIndex={0}
            className="chart-mark"
            role="slider"
            aria-label="Plot area. Use left and right arrow keys to read values by day."
            aria-valuemin={0}
            aria-valuemax={Math.max(0, n - 1)}
            aria-valuenow={cursor ?? Math.max(0, n - 1)}
            aria-valuetext={labelAt(cursor ?? Math.max(0, n - 1))}
            onPointerMove={move}
            onFocus={() => setCursor((c) => c ?? n - 1)}
            onBlur={() => setCursor(null)}
            onKeyDown={key}
          />
        </g>
      </svg>
      {overflowCount > 0 && (
        <ol className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[11px] text-muted">
          {notes.map(({ a, number }) =>
            number === null ? null : (
              <li key={`${a.index}-${a.label}`}>
                <span className="font-semibold text-ink">{number}</span> {a.label} ·{" "}
                {labelAt(a.index)}
              </li>
            ),
          )}
        </ol>
      )}
      {cursor !== null && dates[cursor] !== undefined && (
        <ChartTooltip
          x={M.left + x(cursor)}
          y={M.top}
          width={width}
          title={xLabel ? xLabel(cursor) : fmtFullDay(parseDay(dates[cursor] ?? ""))}
          rows={[
            ...series
              .filter((s) => defined(s.values[cursor] ?? null))
              .map((s) => ({
                key: s.key,
                label: s.label,
                value: yFormat(s.values[cursor] ?? 0),
                color: s.color,
              })),
            ...points
              .filter((p) => p.index === cursor)
              .map((p) => ({
                key: `pt-${p.label}`,
                label: p.label,
                value: p.direction === "up" ? "▲" : "▼",
              })),
            ...(band && band.lower[cursor] != null
              ? [
                  {
                    key: "band",
                    label: band.label,
                    value: `${yFormat(band.lower[cursor] ?? 0)}–${yFormat(band.upper[cursor] ?? 0)}`,
                    color: band.color,
                  },
                ]
              : []),
          ]}
        />
      )}
    </div>
  );
}

/** Tiny trend line for tables (decorative; the row carries the numbers). */
export function Sparkline({
  values,
  color = "rgb(var(--c-ink))",
  width = 96,
  height = 24,
  className,
}: {
  values: readonly number[];
  color?: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  let max = 0;
  for (const v of values) max = Math.max(max, v);
  const x = scaleLinear()
    .domain([0, Math.max(1, values.length - 1)])
    .range([1, width - 3]);
  const y = scaleLinear()
    .domain([0, max || 1])
    .range([height - 2, 2]);
  const d =
    line<number>()
      .x((_, i) => x(i))
      .y((v) => y(v))
      .curve(curveMonotoneX)([...values]) ?? "";
  const last = values[values.length - 1] ?? 0;
  return (
    <svg width={width} height={height} aria-hidden="true" className={`block ${className ?? ""}`}>
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={x(values.length - 1)} cy={y(last)} r={2.5} fill={color} />
    </svg>
  );
}
