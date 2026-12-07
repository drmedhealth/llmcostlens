"use client";

import { scaleUtc } from "d3-scale";
import { useState } from "react";

import { ChartTooltip, fmtDay, fmtMonth, parseDay } from "./primitives";
import { useWidth } from "./useSize";

export interface TimelineItem {
  key: string;
  label: string;
  /** Status text shown at the right of the lane, e.g. "Rising" (identity never by colour). */
  status: string;
  launch: string;
  /** Last day drawn: retirement, or the last date of the data. */
  end: string;
  peak: string | null;
  /** Announced retirement (may be after the data ends). */
  sunset: string | null;
  retired: string | null;
  /** Launch date is before the data starts (bar is cut at the left edge). */
  censored: boolean;
}

export interface TimelineLane {
  companyId: string;
  company: string;
  color: string;
  items: TimelineItem[];
}

const ROW = 22;
const HEAD = 26;
const M = { top: 8, right: 110, bottom: 26, left: 190 };

/**
 * Swimlanes per company: one thin bar per model from launch to retirement (or today), with
 * shape-coded markers: circle = launch, triangle = peak of the 7-day average, hollow diamond =
 * announced sunset, cross = retired. Every lane is labelled; rows are focusable.
 */
export function LifecycleTimeline({
  lanes,
  from,
  to,
}: {
  lanes: readonly TimelineLane[];
  from: string;
  to: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<{ item: TimelineItem; y: number } | null>(null);
  const innerW = Math.max(80, width - M.left - M.right);
  let maxDate = to;
  for (const lane of lanes)
    for (const it of lane.items) if (it.sunset && it.sunset > maxDate) maxDate = it.sunset;
  const x = scaleUtc()
    .domain([parseDay(from), parseDay(maxDate)])
    .range([0, innerW]);
  const px = (iso: string) => x(parseDay(iso < from ? from : iso));
  const rows: (
    { kind: "head"; lane: TimelineLane } | { kind: "item"; lane: TimelineLane; item: TimelineItem }
  )[] = [];
  for (const lane of lanes) {
    rows.push({ kind: "head", lane });
    for (const item of lane.items) rows.push({ kind: "item", lane, item });
  }
  let y = 0;
  const placed = rows.map((r) => {
    const top = y;
    y += r.kind === "head" ? HEAD : ROW;
    return { ...r, top };
  });
  const height = y + M.top + M.bottom;
  const spanDays = (parseDay(maxDate).getTime() - parseDay(from).getTime()) / 86_400_000;
  const ticks = x.ticks(Math.max(2, Math.floor(innerW / 110)));
  const todayX = px(to);

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <g transform={`translate(${M.left},${M.top})`}>
          {ticks.map((t) => (
            <g key={t.toISOString()} transform={`translate(${x(t)},0)`}>
              <line className="chart-grid" y2={y} />
              <text className="chart-text" y={y + 16} textAnchor="middle">
                {spanDays > 240 ? fmtMonth(t) : fmtDay(t)}
              </text>
            </g>
          ))}
          <line x1={todayX} x2={todayX} y2={y} stroke="rgb(var(--c-ink))" strokeDasharray="3 3" />
          <text className="chart-text" x={todayX + 4} y={10}>
            last data
          </text>
          {placed.map((r) => {
            if (r.kind === "head")
              return (
                <g key={`h-${r.lane.companyId}`} transform={`translate(0,${r.top})`}>
                  <rect x={-M.left} y={4} width={10} height={10} fill={r.lane.color} />
                  <text x={-M.left + 16} y={13} className="fill-ink text-[12px] font-semibold">
                    {r.lane.company}
                  </text>
                  <line
                    className="chart-grid"
                    x1={-M.left}
                    x2={innerW + M.right}
                    y1={HEAD - 2}
                    y2={HEAD - 2}
                  />
                </g>
              );
            const it = r.item;
            const cy = r.top + ROW / 2;
            const a = px(it.launch);
            const b = px(it.end);
            return (
              <g
                key={it.key}
                tabIndex={0}
                className="chart-mark"
                role="img"
                aria-label={`${it.label} (${r.lane.company}): launched ${it.launch}${it.peak ? `, peak ${it.peak}` : ""}${it.sunset ? `, retires ${it.sunset}` : ""}${it.retired ? `, retired ${it.retired}` : ""}. Status ${it.status}.`}
                onPointerEnter={() => setActive({ item: it, y: cy })}
                onFocus={() => setActive({ item: it, y: cy })}
                onBlur={() => setActive(null)}
              >
                <rect
                  x={-M.left}
                  y={r.top}
                  width={M.left + innerW + M.right}
                  height={ROW}
                  fill="transparent"
                />
                <text className="chart-text" x={-10} y={cy} dy="0.32em" textAnchor="end">
                  {it.label.length > 26 ? `${it.label.slice(0, 25)}…` : it.label}
                </text>
                <line
                  x1={a}
                  x2={Math.max(a + 1, b)}
                  y1={cy}
                  y2={cy}
                  stroke={r.lane.color}
                  strokeWidth={4}
                  strokeLinecap="round"
                />
                {it.sunset && it.sunset > it.end && (
                  <line
                    x1={b}
                    x2={px(it.sunset)}
                    y1={cy}
                    y2={cy}
                    stroke={r.lane.color}
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                )}
                {!it.censored && (
                  <circle
                    cx={a}
                    cy={cy}
                    r={4.5}
                    fill={r.lane.color}
                    stroke="rgb(var(--c-surface))"
                    strokeWidth={2}
                  />
                )}
                {it.peak && (
                  <path
                    d={`M${px(it.peak)},${cy - 7}L${px(it.peak) + 5.5},${cy + 3}L${px(it.peak) - 5.5},${cy + 3}Z`}
                    fill="rgb(var(--c-ink))"
                    stroke="rgb(var(--c-surface))"
                    strokeWidth={1.5}
                    paintOrder="stroke"
                  />
                )}
                {it.sunset && (
                  <path
                    d={`M${px(it.sunset)},${cy - 6}L${px(it.sunset) + 6},${cy}L${px(it.sunset)},${cy + 6}L${px(it.sunset) - 6},${cy}Z`}
                    fill="rgb(var(--c-surface))"
                    stroke="rgb(var(--c-ink))"
                    strokeWidth={1.5}
                  />
                )}
                {it.retired && (
                  <g stroke="rgb(var(--c-ink))" strokeWidth={2} strokeLinecap="round">
                    <line x1={px(it.retired) - 5} x2={px(it.retired) + 5} y1={cy - 5} y2={cy + 5} />
                    <line x1={px(it.retired) - 5} x2={px(it.retired) + 5} y1={cy + 5} y2={cy - 5} />
                  </g>
                )}
                <text className="chart-text" x={innerW + 10} y={cy} dy="0.32em">
                  {it.status}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      {active && (
        <ChartTooltip
          x={M.left + px(active.item.end)}
          y={M.top + active.y + 10}
          width={width}
          title={active.item.label}
          rows={[
            {
              key: "l",
              label: active.item.censored ? "launch (before the data)" : "launch",
              value: active.item.launch,
            },
            ...(active.item.peak
              ? [{ key: "p", label: "peak (7-day avg)", value: active.item.peak }]
              : []),
            ...(active.item.sunset
              ? [{ key: "s", label: "announced retirement", value: active.item.sunset }]
              : []),
            ...(active.item.retired
              ? [{ key: "r", label: "retired", value: active.item.retired }]
              : []),
            { key: "st", label: "status", value: active.item.status },
          ]}
        />
      )}
    </div>
  );
}
