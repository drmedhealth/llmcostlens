"use client";

import { scaleLinear } from "d3-scale";
import { useState } from "react";

import { ChartTooltip } from "./primitives";
import { useWidth } from "./useSize";

export interface WaterfallStep {
  key: string;
  label: string;
  /** Change contributed by this step (may be negative). */
  delta: number;
  color: string;
  detail?: string;
}

const ROW = 30;
const BAR = 18;

/**
 * Horizontal waterfall: a start total, one floating bar per contribution (from the running total
 * to the running total plus its change) and an end total. Sign is written in the value label, so
 * direction never depends on colour; colour carries the company.
 */
export function WaterfallChart({
  start,
  steps,
  format,
  startLabel,
  endLabel,
  labelWidth = 170,
}: {
  start: number;
  steps: readonly WaterfallStep[];
  format: (v: number) => string;
  startLabel: string;
  endLabel: string;
  labelWidth?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const valueSpace = 72;
  const innerW = Math.max(60, width - labelWidth - valueSpace);
  // Running totals before and after each step (prefix sums).
  const cumulative = [start];
  for (const step of steps) cumulative.push((cumulative[cumulative.length - 1] ?? 0) + step.delta);
  const running = cumulative[cumulative.length - 1] ?? start;
  const rows = [
    {
      key: "__start",
      label: startLabel,
      from: 0,
      to: start,
      color: "rgb(var(--c-line))",
      value: start,
      total: true,
      detail: undefined as string | undefined,
    },
    ...steps.map((s, i) => {
      return {
        key: s.key,
        label: s.label,
        from: cumulative[i] ?? 0,
        to: cumulative[i + 1] ?? 0,
        color: s.color,
        value: s.delta,
        total: false,
        detail: s.detail,
      };
    }),
  ];
  rows.push({
    key: "__end",
    label: endLabel,
    from: 0,
    to: running,
    color: "rgb(var(--c-line))",
    value: running,
    total: true,
    detail: undefined,
  });
  let lo = 0;
  let hi = 0;
  for (const r of rows) {
    lo = Math.min(lo, r.from, r.to);
    hi = Math.max(hi, r.from, r.to);
  }
  const x = scaleLinear()
    .domain([lo, hi || 1])
    .range([0, innerW]);
  const height = rows.length * ROW + 4;
  const current = active !== null ? rows[active] : undefined;
  const signed = (v: number, total: boolean) =>
    total ? format(v) : `${v >= 0 ? "+" : "−"}${format(Math.abs(v))}`;
  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <g transform={`translate(${labelWidth},0)`}>
          <line className="chart-axis" x1={x(0)} x2={x(0)} y2={height} />
          {rows.map((r, i) => {
            const y = i * ROW + (ROW - BAR) / 2;
            const a = x(Math.min(r.from, r.to));
            const b = x(Math.max(r.from, r.to));
            const next = rows[i + 1];
            return (
              <g
                key={r.key}
                tabIndex={0}
                className="chart-mark"
                role="img"
                aria-label={`${r.label}: ${signed(r.value, r.total)}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                <rect
                  x={-labelWidth}
                  y={i * ROW}
                  width={labelWidth + innerW + valueSpace}
                  height={ROW}
                  fill="transparent"
                />
                <text className="chart-text" x={-10} y={y + BAR / 2} dy="0.32em" textAnchor="end">
                  {r.label.length > 24 ? `${r.label.slice(0, 23)}…` : r.label}
                </text>
                <rect
                  x={a}
                  y={y}
                  width={Math.max(1.5, b - a)}
                  height={BAR}
                  rx={2}
                  fill={r.color}
                  stroke={r.total ? "rgb(var(--c-ink))" : "none"}
                  strokeWidth={r.total ? 1 : 0}
                />
                <text className="chart-text" x={b + 6} y={y + BAR / 2} dy="0.32em">
                  {signed(r.value, r.total)}
                </text>
                {next && !r.total && (
                  <line
                    x1={x(r.to)}
                    x2={x(r.to)}
                    y1={y + BAR}
                    y2={y + ROW}
                    stroke="rgb(var(--c-line))"
                    strokeDasharray="2 2"
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {current && active !== null && (
        <ChartTooltip
          x={labelWidth + x(Math.max(current.from, current.to))}
          y={active * ROW + ROW}
          width={width}
          title={current.label}
          rows={[
            {
              key: "v",
              label: current.total ? "total" : "change",
              value: signed(current.value, current.total),
              color: current.color,
            },
            ...(current.detail ? [{ key: "d", label: current.detail, value: "" }] : []),
          ]}
        />
      )}
    </div>
  );
}
