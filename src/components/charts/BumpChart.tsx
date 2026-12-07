"use client";

import { scaleLinear, scalePoint } from "d3-scale";
import { curveBumpX, line } from "d3-shape";
import { useState } from "react";

import { ChartTooltip, fmtDay, parseDay } from "./primitives";
import { useWidth } from "./useSize";

export interface BumpSeries {
  key: string;
  label: string;
  color: string;
  ranks: readonly (number | undefined)[];
}

const M = { top: 12, right: 170, bottom: 24, left: 34 };

/**
 * Rank over time (1 at the top). Lines carry company colour; the right edge is direct-labelled
 * with the model name so identity never depends on colour. Hover or focus a line to isolate it.
 */
export function BumpChart({
  dates,
  series,
  maxRank = 15,
}: {
  dates: readonly string[];
  series: readonly BumpSeries[];
  maxRank?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<string | null>(null);
  const height = maxRank * 26 + M.top + M.bottom;
  const innerW = Math.max(60, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const x = scalePoint<number>()
    .domain(dates.map((_, i) => i))
    .range([0, innerW]);
  const y = scaleLinear().domain([1, maxRank]).range([0, innerH]);
  const gen = line<number | undefined>()
    .defined((r) => r !== undefined && r <= maxRank)
    .x((_, i) => x(i) ?? 0)
    .y((r) => y(r ?? maxRank))
    .curve(curveBumpX);
  const activeSeries = series.find((s) => s.key === active);
  const last = dates.length - 1;
  const step = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(innerW / 80))));

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <g transform={`translate(${M.left},${M.top})`}>
          {Array.from({ length: maxRank }, (_, i) => i + 1).map((r) => (
            <g key={r} transform={`translate(0,${y(r)})`}>
              <line className="chart-grid" x2={innerW} />
              <text className="chart-text" x={-8} dy="0.32em" textAnchor="end">
                #{r}
              </text>
            </g>
          ))}
          {dates.map((d, i) =>
            i % step === 0 || i === last ? (
              <text key={d} className="chart-text" x={x(i)} y={innerH + 18} textAnchor="middle">
                {fmtDay(parseDay(d))}
              </text>
            ) : null,
          )}
          {series.map((s) => {
            const dim = active !== null && active !== s.key;
            const lastRank = s.ranks[last];
            return (
              <g
                key={s.key}
                tabIndex={0}
                className="chart-mark"
                aria-label={`${s.label}: rank ${lastRank ?? "outside top " + maxRank} on the last date`}
                onPointerEnter={() => setActive(s.key)}
                onFocus={() => setActive(s.key)}
                onBlur={() => setActive(null)}
                opacity={dim ? 0.18 : 1}
              >
                <path
                  d={gen([...s.ranks]) ?? ""}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                />
                <path
                  d={gen([...s.ranks]) ?? ""}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={active === s.key ? 3 : 2}
                  strokeLinecap="round"
                />
                {s.ranks.map((r, i) =>
                  r !== undefined && r <= maxRank ? (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(r)}
                      r={4}
                      fill={s.color}
                      stroke="rgb(var(--c-surface))"
                      strokeWidth={2}
                    />
                  ) : null,
                )}
                {lastRank !== undefined && lastRank <= maxRank && (
                  <text className="chart-label" x={innerW + 10} y={y(lastRank)} dy="0.35em">
                    {s.label.length > 22 ? `${s.label.slice(0, 21)}…` : s.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {activeSeries && (
        <ChartTooltip
          x={M.left + innerW}
          y={M.top}
          width={width}
          title={activeSeries.label}
          rows={activeSeries.ranks
            .map((r, i) => ({ r, i }))
            .filter(({ i }) => i >= last - 4)
            .map(({ r, i }) => ({
              key: String(i),
              label: dates[i] ? fmtDay(parseDay(dates[i])) : "",
              value: r === undefined || r > maxRank ? `>${maxRank}` : `#${r}`,
              color: activeSeries.color,
            }))}
        />
      )}
    </div>
  );
}
