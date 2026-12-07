"use client";

import { scaleLinear } from "d3-scale";
import { motion, useReducedMotion } from "framer-motion";
import { Pause, Play } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { fmtFullDay, hBarPath, parseDay } from "./primitives";
import { useWidth } from "./useSize";

export interface RaceItem {
  key: string;
  label: string;
  value: number;
  color: string;
}

const ROW = 28;
const BAR = 18;

/**
 * Bar chart race: the top N on each day, re-ranked with spring transitions. Play/pause and a
 * scrubber (a native range input, so it is keyboard and screen-reader operable). Never
 * autoplays under reduced motion.
 */
export function BarRace({
  dates,
  frame,
  format,
  topN = 12,
}: {
  dates: readonly string[];
  frame: (dayIndex: number) => RaceItem[];
  format: (v: number) => string;
  topN?: number;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const { ref, width } = useWidth<HTMLDivElement>();
  const [day, setDay] = useState(Math.max(0, dates.length - 1));
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setDay((d) => {
        if (d >= dates.length - 1) {
          setPlaying(false);
          return d;
        }
        return d + 1;
      });
    }, 160);
    return () => clearInterval(timer);
  }, [playing, dates.length]);

  const items = [...frame(day)].sort((a, b) => b.value - a.value).slice(0, topN);
  const max = Math.max(...items.map((i) => i.value), 0) || 1;
  const labelW = Math.min(190, width * 0.34);
  const x = scaleLinear()
    .domain([0, max])
    .range([0, Math.max(40, width - labelW - 70)]);
  const height = topN * ROW + 6;

  return (
    <div ref={ref} className="w-full">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-accent btn-sm"
          onClick={() => {
            if (!playing && day >= dates.length - 1) setDay(0);
            setPlaying((p) => !p);
          }}
          aria-pressed={playing}
        >
          {playing ? (
            <Pause aria-hidden className="size-3.5" />
          ) : (
            <Play aria-hidden className="size-3.5" />
          )}
          {playing ? "Pause" : "Play"}
        </button>
        <label htmlFor={`${id}-scrub`} className="sr-only">
          Day shown in the bar chart race
        </label>
        <input
          id={`${id}-scrub`}
          type="range"
          min={0}
          max={Math.max(0, dates.length - 1)}
          value={day}
          onChange={(e) => {
            setPlaying(false);
            setDay(Number(e.target.value));
          }}
          aria-valuetext={dates[day] ? fmtFullDay(parseDay(dates[day])) : ""}
          className="min-w-40 flex-1 accent-[rgb(var(--c-accent-text))]"
        />
        {/* Announce the day only when paused: during play it would speak every frame. */}
        <span className="num text-sm text-ink" aria-live={playing ? "off" : "polite"}>
          {dates[day] ? fmtFullDay(parseDay(dates[day])) : "–"}
        </span>
      </div>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        <line className="chart-axis" x1={labelW} x2={labelW} y2={height} />
        {items.map((item, rank) => (
          <motion.g
            key={item.key}
            initial={false}
            animate={{ y: rank * ROW }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 32 }}
          >
            <text
              className="chart-label"
              x={labelW - 8}
              y={BAR / 2 + 4}
              dy="0.35em"
              textAnchor="end"
            >
              {item.label.length > 26 ? `${item.label.slice(0, 25)}…` : item.label}
            </text>
            <motion.path
              initial={false}
              animate={{ d: hBarPath(labelW + 1, 4, x(item.value), BAR) }}
              transition={{ duration: reduce ? 0 : 0.18, ease: "linear" }}
              fill={item.color}
            />
            <text className="chart-text" x={labelW + 6 + x(item.value)} y={BAR / 2 + 4} dy="0.35em">
              {format(item.value)}
            </text>
          </motion.g>
        ))}
      </svg>
    </div>
  );
}
