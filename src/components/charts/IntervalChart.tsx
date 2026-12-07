"use client";

import { scaleLinear } from "d3-scale";
import { useState } from "react";

import { ChartTooltip } from "./primitives";
import { useWidth } from "./useSize";

export interface IntervalDatum {
  key: string;
  label: string;
  color: string;
  estimate: number;
  lower: number;
  upper: number;
}

const ROW = 40;

/**
 * Point estimate with an interval per row (a forest plot), with a solid zero line. Each row is
 * focusable and shows its numbers in a tooltip; the label column carries identity.
 */
export function IntervalChart({
  data,
  format,
  labelWidth = 170,
}: {
  data: readonly IntervalDatum[];
  format: (v: number) => string;
  labelWidth?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const innerW = Math.max(60, width - labelWidth - 24);
  let lo = 0;
  let hi = 0;
  for (const d of data) {
    lo = Math.min(lo, d.lower);
    hi = Math.max(hi, d.upper);
  }
  const pad = (hi - lo) * 0.08 || 0.1;
  const x = scaleLinear()
    .domain([lo - pad, hi + pad])
    .range([0, innerW])
    .nice();
  const height = data.length * ROW + 28;
  const current = active !== null ? data[active] : undefined;
  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <g transform={`translate(${labelWidth},4)`}>
          {x.ticks(5).map((t) => (
            <g key={t} transform={`translate(${x(t)},0)`}>
              <line className="chart-grid" y2={data.length * ROW} />
              <text className="chart-text" y={data.length * ROW + 16} textAnchor="middle">
                {format(t)}
              </text>
            </g>
          ))}
          <line
            x1={x(0)}
            x2={x(0)}
            y2={data.length * ROW}
            stroke="rgb(var(--c-ink))"
            strokeWidth={1}
          />
          {data.map((d, i) => {
            const cy = i * ROW + ROW / 2;
            return (
              <g
                key={d.key}
                tabIndex={0}
                className="chart-mark"
                role="img"
                aria-label={`${d.label}: ${format(d.estimate)}, 90% band ${format(d.lower)} to ${format(d.upper)}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                <rect
                  x={-labelWidth}
                  y={i * ROW}
                  width={labelWidth + innerW}
                  height={ROW}
                  fill="transparent"
                />
                <text className="chart-text" x={-10} y={cy} dy="0.32em" textAnchor="end">
                  {d.label.length > 24 ? `${d.label.slice(0, 23)}…` : d.label}
                </text>
                <line
                  x1={x(d.lower)}
                  x2={x(d.upper)}
                  y1={cy}
                  y2={cy}
                  stroke={d.color}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
                <line
                  x1={x(d.lower)}
                  x2={x(d.lower)}
                  y1={cy - 6}
                  y2={cy + 6}
                  stroke={d.color}
                  strokeWidth={2}
                />
                <line
                  x1={x(d.upper)}
                  x2={x(d.upper)}
                  y1={cy - 6}
                  y2={cy + 6}
                  stroke={d.color}
                  strokeWidth={2}
                />
                <circle
                  cx={x(d.estimate)}
                  cy={cy}
                  r={5}
                  fill={d.color}
                  stroke="rgb(var(--c-surface))"
                  strokeWidth={2}
                />
              </g>
            );
          })}
        </g>
      </svg>
      {current && active !== null && (
        <ChartTooltip
          x={labelWidth + x(current.estimate)}
          y={active * ROW + ROW}
          width={width}
          title={current.label}
          rows={[
            { key: "e", label: "estimate", value: format(current.estimate), color: current.color },
            {
              key: "b",
              label: "90% band",
              value: `${format(current.lower)} to ${format(current.upper)}`,
            },
          ]}
        />
      )}
    </div>
  );
}
