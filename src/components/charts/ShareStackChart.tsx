"use client";

import { scaleLinear } from "d3-scale";
import {
  area,
  curveMonotoneX,
  stack,
  stackOffsetExpand,
  stackOffsetNone,
  stackOrderNone,
} from "d3-shape";
import { motion } from "framer-motion";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { pct } from "@/lib/analytics/format";

import { ChartTooltip, fmtDay, fmtFullDay, parseDay, tickIndices } from "./primitives";
import { useWidth } from "./useSize";

export interface StackSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

const M = { top: 8, right: 12, bottom: 24, left: 40 };
const CONTEXT_H = 46;

/**
 * 100% stacked area of shares over time with a crosshair tooltip and brush-to-zoom.
 * Keyboard: focus the plot and use Left/Right to move the crosshair; focus the brush and use
 * Left/Right to pan, Shift+Left/Right to resize, Escape to reset.
 */
export function ShareStackChart({
  dates,
  series,
  height = 300,
  valueFormat = pct,
  expand = true,
}: {
  dates: readonly string[];
  series: readonly StackSeries[];
  height?: number;
  valueFormat?: (v: number) => string;
  /** true: shares (stackOffsetExpand); false: absolute values. */
  expand?: boolean;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const n = dates.length;
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const drag = useRef<{ start: number } | null>(null);
  const [z0, z1] = zoom ?? [0, Math.max(0, n - 1)];

  const stacked = useMemo(() => {
    const rows = dates.map((_, d) =>
      Object.fromEntries(series.map((s) => [s.key, s.values[d] ?? 0])),
    );
    return stack<Record<string, number>>()
      .keys(series.map((s) => s.key))
      .order(stackOrderNone)
      .offset(expand ? stackOffsetExpand : stackOffsetNone)(rows);
  }, [dates, series, expand]);

  const maxY = useMemo(() => {
    if (expand) return 1;
    let m = 0;
    for (const layer of stacked) for (const p of layer) m = Math.max(m, p[1]);
    return m || 1;
  }, [stacked, expand]);

  const innerW = Math.max(10, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const x = scaleLinear()
    .domain([z0, Math.max(z0 + 1, z1)])
    .range([0, innerW]);
  const y = scaleLinear().domain([0, maxY]).range([innerH, 0]);
  const xc = scaleLinear()
    .domain([0, Math.max(1, n - 1)])
    .range([0, innerW]);
  const yc = scaleLinear()
    .domain([0, maxY])
    .range([CONTEXT_H - 6, 2]);

  const visible = (i: number) => i >= z0 && i <= z1;
  const paths = stacked.map((layer) => {
    const all = layer.map((p, i) => ({ i, p: [p[0], p[1]] as [number, number] }));
    const points = all.filter(({ i }) => visible(i));
    const gen = area<{ i: number; p: [number, number] }>()
      .x(({ i }) => x(i))
      .y0(({ p }) => y(p[0]))
      .y1(({ p }) => y(p[1]))
      .curve(curveMonotoneX);
    const ctx = area<{ i: number; p: [number, number] }>()
      .x(({ i }) => xc(i))
      .y0(({ p }) => yc(p[0]))
      .y1(({ p }) => yc(p[1]))
      .curve(curveMonotoneX);
    return { main: gen(points) ?? "", context: ctx(all) ?? "" };
  });

  const indexAt = (clientX: number, el: Element, invert: (px: number) => number) => {
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round(invert(clientX - rect.left))));
  };

  const onPlotMove = (event: PointerEvent<SVGRectElement>) =>
    setCursor(indexAt(event.clientX, event.currentTarget, (px) => x.invert(px)));
  const onPlotKey = (event: KeyboardEvent<SVGRectElement>) => {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    )
      return;
    event.preventDefault();
    setCursor((c) => {
      const base = c ?? z1;
      if (event.key === "Home") return z0;
      if (event.key === "End") return z1;
      return Math.max(z0, Math.min(z1, base + (event.key === "ArrowLeft" ? -1 : 1)));
    });
  };

  const onBrushDown = (event: PointerEvent<SVGRectElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const i = indexAt(event.clientX, event.currentTarget, (px) => xc.invert(px));
    drag.current = { start: i };
  };
  const onBrushMove = (event: PointerEvent<SVGRectElement>) => {
    if (!drag.current) return;
    const i = indexAt(event.clientX, event.currentTarget, (px) => xc.invert(px));
    const a = Math.min(drag.current.start, i);
    const b = Math.max(drag.current.start, i);
    if (b - a >= 2) setZoom([a, b]);
  };
  const onBrushUp = () => {
    drag.current = null;
  };
  const onBrushKey = (event: KeyboardEvent<SVGRectElement>) => {
    if (event.key === "Escape") {
      setZoom(null);
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const dir = event.key === "ArrowLeft" ? -1 : 1;
    const step = Math.max(1, Math.round(n / 40));
    setZoom(() => {
      let a = z0;
      let b = z1;
      if (event.shiftKey) b = Math.max(a + 2, Math.min(n - 1, b + dir * step));
      else {
        const span = b - a;
        a = Math.max(0, Math.min(n - 1 - span, a + dir * step));
        b = a + span;
      }
      return a === 0 && b === n - 1 ? null : [a, b];
    });
  };

  const ticks = tickIndices(z1 - z0 + 1, Math.max(2, Math.floor(innerW / 90))).map((t) => t + z0);
  const cursorIdx = cursor !== null && visible(cursor) ? cursor : null;
  const totalH = height + CONTEXT_H + 8;

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setCursor(null)}>
      <svg
        data-chart
        width={width}
        height={totalH}
        className="block overflow-visible"
        role="presentation"
      >
        <g transform={`translate(${M.left},${M.top})`}>
          {y.ticks(4).map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line className="chart-grid" x2={innerW} />
              <text className="chart-text" x={-6} dy="0.32em" textAnchor="end">
                {expand ? `${Math.round(t * 100)}%` : valueFormat(t)}
              </text>
            </g>
          ))}
          {paths.map((p, i) => (
            <motion.path
              key={series[i]?.key ?? i}
              d={p.main}
              fill={series[i]?.color}
              fillOpacity={0.9}
              stroke="rgb(var(--c-surface))"
              strokeWidth={1}
              initial={false}
              animate={{ d: p.main }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
          ))}
          <line className="chart-axis" y1={innerH} y2={innerH} x2={innerW} />
          {ticks.map((t) => (
            <text key={t} className="chart-text" x={x(t)} y={innerH + 16} textAnchor="middle">
              {dates[t] ? fmtDay(parseDay(dates[t])) : ""}
            </text>
          ))}
          {cursorIdx !== null && (
            <line
              x1={x(cursorIdx)}
              x2={x(cursorIdx)}
              y2={innerH}
              stroke="rgb(var(--c-ink))"
              strokeWidth={1}
            />
          )}
          <rect
            width={innerW}
            height={innerH}
            fill="transparent"
            tabIndex={0}
            className="chart-mark"
            role="slider"
            aria-label="Plot area. Use left and right arrow keys to read values by day."
            aria-valuemin={z0}
            aria-valuemax={z1}
            aria-valuenow={cursorIdx ?? z1}
            aria-valuetext={dates[cursorIdx ?? z1] ?? ""}
            onPointerMove={onPlotMove}
            onFocus={() => setCursor((c) => c ?? z1)}
            onBlur={() => setCursor(null)}
            onKeyDown={onPlotKey}
          />
        </g>
        <g transform={`translate(${M.left},${height + 6})`}>
          {paths.map((p, i) => (
            <path
              key={series[i]?.key ?? i}
              d={p.context}
              fill={series[i]?.color}
              fillOpacity={0.45}
            />
          ))}
          <rect width={innerW} height={CONTEXT_H - 4} fill="none" className="chart-axis" />
          {zoom && (
            <rect
              x={xc(z0)}
              width={Math.max(2, xc(z1) - xc(z0))}
              height={CONTEXT_H - 4}
              fill="rgb(var(--c-accent) / 0.25)"
              stroke="rgb(var(--c-ink))"
              strokeWidth={1}
              pointerEvents="none"
            />
          )}
          <rect
            width={innerW}
            height={CONTEXT_H - 4}
            fill="transparent"
            tabIndex={0}
            className="chart-mark cursor-ew-resize"
            role="slider"
            aria-label="Zoom brush. Drag to select a range. Arrow keys pan, Shift plus arrows resize, Escape resets."
            aria-valuemin={0}
            aria-valuemax={Math.max(0, n - 1)}
            aria-valuenow={z0}
            aria-valuetext={`Showing ${dates[z0] ?? ""} to ${dates[z1] ?? ""}`}
            onPointerDown={onBrushDown}
            onPointerMove={onBrushMove}
            onPointerUp={onBrushUp}
            onDoubleClick={() => setZoom(null)}
            onKeyDown={onBrushKey}
          />
        </g>
      </svg>
      {zoom && (
        <button
          type="button"
          className="btn-outline absolute top-1 right-2 btn-sm"
          onClick={() => setZoom(null)}
        >
          Reset zoom
        </button>
      )}
      {cursorIdx !== null && dates[cursorIdx] && (
        <ChartTooltip
          x={M.left + x(cursorIdx)}
          y={M.top}
          width={width}
          title={fmtFullDay(parseDay(dates[cursorIdx] ?? ""))}
          rows={[...series].reverse().map((s, i) => {
            const layer = stacked[series.length - 1 - i];
            const point = layer?.[cursorIdx];
            const v = point ? point[1] - point[0] : 0;
            return {
              key: s.key,
              label: s.label,
              value: expand ? pct(v) : valueFormat(v),
              color: s.color,
            };
          })}
        />
      )}
    </div>
  );
}
