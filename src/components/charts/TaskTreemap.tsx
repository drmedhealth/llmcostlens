"use client";

import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from "d3-hierarchy";
import { useMemo, useState } from "react";

import { CompanyBadge } from "@/components/ui/CompanyBadge";
import type { MacroRow, TaskRow } from "@/lib/data/tasks";

import { ChartTooltip } from "./primitives";
import { useWidth } from "./useSize";

/**
 * Category fills. Light, solid tones so the dark caption text keeps >= 7:1 in both themes; the
 * category is also named in each group header and in every tile's label, never colour alone.
 */
export const MACRO_FILLS: Readonly<Record<string, string>> = {
  code: "#c6f432",
  data: "#6fd3ee",
  agent: "#f5ad55",
  general: "#c3b3f7",
};
const FALLBACK_FILL = "#cfc9bc";
const INK = "#0b0d10";

export function macroFill(key: string): string {
  return MACRO_FILLS[key] ?? FALLBACK_FILL;
}

type Node = { key: string; label: string; value?: number; task?: TaskRow; children?: Node[] };

function fit(text: string, width: number, charWidth: number): string {
  const max = Math.floor(width / charWidth);
  if (text.length <= max) return text;
  return max <= 3 ? "" : `${text.slice(0, max - 1)}…`;
}

/** Category -> task treemap. Area = share of classified traffic; each tile names its top model. */
export function TaskTreemap({
  data,
  format,
  metricLabel,
  selected,
  onSelect,
}: {
  data: readonly MacroRow[];
  format: (share: number) => string;
  metricLabel: string;
  selected?: string | null;
  onSelect?: (tag: string) => void;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const height = width < 560 ? 560 : 480;
  const [active, setActive] = useState<HierarchyRectangularNode<Node> | null>(null);
  const root = useMemo(() => {
    const tree: Node = {
      key: "root",
      label: "All",
      children: data.map((g) => ({
        key: g.key,
        label: g.label,
        children: g.tasks.map((t) => ({ key: t.tag, label: t.name, value: t.share, task: t })),
      })),
    };
    const h = hierarchy(tree)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return treemap<Node>()
      .size([width, height])
      .paddingInner(3)
      .paddingTop((d) => (d.depth === 1 ? 22 : 0))
      .tile(treemapSquarify.ratio(1.2))
      .round(true)(h);
  }, [data, width, height]);
  const groupOf = (n: HierarchyRectangularNode<Node>) => n.ancestors().find((a) => a.depth === 1);

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        {(root.children ?? []).map((group) => (
          <g key={group.data.key}>
            <rect
              x={group.x0}
              y={group.y0}
              width={group.x1 - group.x0}
              height={group.y1 - group.y0}
              fill="rgb(var(--c-surface-2))"
            />
            <rect
              x={group.x0}
              y={group.y0}
              width={4}
              height={18}
              fill={macroFill(group.data.key)}
            />
            {group.x1 - group.x0 > 56 && (
              <text
                className="chart-label"
                x={group.x0 + 9}
                y={group.y0 + 14}
                fontWeight={600}
                fill="rgb(var(--c-ink))"
              >
                {fit(
                  `${group.data.label} · ${format(group.value ?? 0)}`,
                  group.x1 - group.x0 - 12,
                  6.6,
                )}
              </text>
            )}
          </g>
        ))}
        {root.leaves().map((leaf) => {
          const task = leaf.data.task;
          if (!task) return null;
          const top = task.models[0];
          const isSelected = selected === task.tag;
          return (
            <g
              key={task.tag}
              tabIndex={0}
              className="chart-mark"
              role="button"
              aria-pressed={isSelected}
              aria-label={`${task.name} (${task.macroLabel}): ${format(task.share)} of classified ${metricLabel}${top ? `. Top model ${top.name} (${top.company}), ${format(top.share)} of this task` : ""}`}
              onPointerEnter={() => setActive(leaf)}
              onFocus={() => setActive(leaf)}
              onBlur={() => setActive(null)}
              onClick={() => onSelect?.(task.tag)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect?.(task.tag);
                }
              }}
            >
              <rect
                x={leaf.x0}
                y={leaf.y0}
                width={leaf.x1 - leaf.x0}
                height={leaf.y1 - leaf.y0}
                fill={macroFill(groupOf(leaf)?.data.key ?? "")}
                opacity={active && active !== leaf ? 0.72 : 1}
                stroke={isSelected ? INK : "none"}
                strokeWidth={isSelected ? 2.5 : 0}
              />
            </g>
          );
        })}
        {/* Captions are decorative: each tile's accessible name is its aria-label above. */}
        <g aria-hidden="true" pointerEvents="none">
          {root.leaves().map((leaf) => {
            const task = leaf.data.task;
            if (!task) return null;
            const w = leaf.x1 - leaf.x0;
            const h = leaf.y1 - leaf.y0;
            const top = task.models[0];
            const name = fit(task.name, w - 10, 6.6);
            return (
              <g key={`t-${task.tag}`}>
                {w > 48 && h > 24 && name && (
                  <text
                    x={leaf.x0 + 6}
                    y={leaf.y0 + 16}
                    fill={INK}
                    fontSize={12}
                    fontWeight={600}
                    fontFamily="var(--font-sans)"
                  >
                    {name}
                  </text>
                )}
                {w > 48 && h > 42 && (
                  <text
                    x={leaf.x0 + 6}
                    y={leaf.y0 + 31}
                    fill={INK}
                    fontSize={11}
                    fontFamily="var(--font-mono)"
                  >
                    {format(task.share)}
                  </text>
                )}
                {top && w > 70 && h > 66 && (
                  <g transform={`translate(${leaf.x0 + 6} ${leaf.y0 + 41})`}>
                    <CompanyBadge companyId={top.companyId} size={16} />
                    <text x={21} y={12} fill={INK} fontSize={11} fontFamily="var(--font-sans)">
                      {fit(top.name, w - 34, 6.2)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {active?.data.task && (
        <ChartTooltip
          x={Math.min(active.x1 - 10, width - 10)}
          y={active.y0}
          width={width}
          title={`${groupOf(active)?.data.label ?? ""} › ${active.data.task.name}`}
          rows={active.data.task.models.slice(0, 5).map((m) => ({
            key: m.id,
            label: `${m.name} (${m.company})`,
            value: format(m.share),
          }))}
          footer={`${format(active.data.task.share)} of classified ${metricLabel}; model shares are within this task`}
        />
      )}
    </div>
  );
}
