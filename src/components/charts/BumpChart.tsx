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
  // Only the ranks the series visit (best rank − 2 down to maxRank), with rows that shrink when
  // there are many, so a chart with a low-ranked model does not grow to ~1,000 px.
  let best = maxRank;
  for (const s of series)
    for (const r of s.ranks) if (r !== undefined && r >= 1 && r < best) best = r;
  const top = Math.max(1, Math.min(best - 2, maxRank - 1));
  const rows = maxRank - top + 1;
  const rowH = rows <= 16 ? 26 : Math.max(11, Math.round(416 / rows));
  const tickEvery = rows <= 16 ? 1 : 5;
  const rankTicks = Array.from({ length: rows }, (_, i) => top + i).filter(
    (r) => r === top || r === maxRank || r % tickEvery === 0,
  );
  const height = rows * rowH + M.top + M.bottom;
  const innerW = Math.max(60, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const x = scalePoint<number>()
    .domain(dates.map((_, i) => i))
    .range([0, innerW]);
  const y = scaleLinear().domain([top, maxRank]).range([0, innerH]);
  const gen = line<number | undefined>()
    .defined((r) => r !== undefined && r <= maxRank && r >= top)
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
          {rankTicks.map((r) => (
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
                role="img"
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
