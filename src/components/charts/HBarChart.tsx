"use client";

import { scaleLinear } from "d3-scale";
import { motion } from "framer-motion";
import { useState } from "react";

import { ChartTooltip, hBarPath } from "./primitives";
import { useWidth } from "./useSize";

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Shown in the tooltip under the value. */
  detail?: string;
}

const ROW = 30;
const BAR = 18;

/**
 * Ranked horizontal bars: <=24px thick, 4px rounded data end, square baseline, value at the
 * tip, 2px surface gap between rows. Each bar is focusable and shows its tooltip on focus.
 */
export function HBarChart({
  data,
  format,
  labelWidth = 150,
}: {
  data: readonly BarDatum[];
  format: (v: number) => string;
  labelWidth?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const valueSpace = 64;
  const innerW = Math.max(40, width - labelWidth - valueSpace);
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const x = scaleLinear().domain([0, max]).range([0, innerW]);
  const height = data.length * ROW + 4;
  const hovered = active !== null ? data[active] : undefined;

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <line className="chart-axis" x1={labelWidth} x2={labelWidth} y2={height} />
        {data.map((d, i) => {
          const y = i * ROW + (ROW - BAR) / 2;
          return (
            <g
              key={d.key}
              tabIndex={0}
              className="chart-mark"
              role="img"
              aria-label={`${d.label}: ${format(d.value)}${d.detail ? `, ${d.detail}` : ""}`}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <rect x={0} y={i * ROW} width={width} height={ROW} fill="transparent" />
              <text
                className="chart-label"
                x={labelWidth - 8}
                y={y + BAR / 2}
                dy="0.35em"
                textAnchor="end"
              >
                {d.label.length > 24 ? `${d.label.slice(0, 23)}…` : d.label}
              </text>
              <motion.path
                d={hBarPath(labelWidth + 1, y, x(d.value), BAR)}
                fill={d.color}
                opacity={active === null || active === i ? 1 : 0.55}
                initial={false}
                animate={{ d: hBarPath(labelWidth + 1, y, x(d.value), BAR) }}
                transition={{ duration: 0.5, ease: "easeOut" }}
              />
              <text
                className="chart-text"
                x={labelWidth + 6 + x(d.value)}
                y={y + BAR / 2}
                dy="0.35em"
              >
                {format(d.value)}
              </text>
            </g>
          );
        })}
      </svg>
      {hovered && active !== null && (
        <ChartTooltip
          x={labelWidth + x(hovered.value)}
          y={active * ROW}
          width={width}
          title={hovered.label}
          rows={[
            {
              key: "v",
              label: hovered.detail ?? "",
              value: format(hovered.value),
              color: hovered.color,
            },
          ]}
        />
      )}
    </div>
  );
}
