"use client";

import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from "d3-hierarchy";
import { useMemo, useState } from "react";

import { ChartTooltip } from "./primitives";
import { useWidth } from "./useSize";

export interface TreeLeaf {
  key: string;
  label: string;
  value: number;
}
export interface TreeFamily {
  key: string;
  label: string;
  children: TreeLeaf[];
}
export interface TreeCompany {
  key: string;
  label: string;
  color: string;
  children: TreeFamily[];
}

type Node = { key: string; label: string; value?: number; color?: string; children?: Node[] };

/**
 * Company -> family -> model treemap. Area = tokens. Companies carry their colour; families
 * are outlined with a 2px surface gap; labels only where they fit. Every leaf is focusable.
 */
export function Treemap({
  data,
  format,
  height = 440,
  onSelect,
}: {
  data: readonly TreeCompany[];
  format: (v: number) => string;
  height?: number;
  onSelect?: (key: string) => void;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<HierarchyRectangularNode<Node> | null>(null);
  const root = useMemo(() => {
    const tree: Node = {
      key: "root",
      label: "All",
      children: data.map((c) => ({
        key: c.key,
        label: c.label,
        color: c.color,
        children: c.children.map((f) => ({
          key: f.key,
          label: f.label,
          children: f.children.map((m) => ({ ...m })),
        })),
      })),
    };
    const h = hierarchy(tree)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return treemap<Node>()
      .size([width, height])
      .paddingInner(2)
      .paddingTop((d) => (d.depth === 1 ? 18 : 0))
      .tile(treemapSquarify.ratio(1.3))
      .round(true)(h);
  }, [data, width, height]);
  const total = root.value ?? 0;
  const colorOf = (n: HierarchyRectangularNode<Node>) =>
    n.ancestors().find((a) => a.depth === 1)?.data.color ?? "var(--series-other)";

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setActive(null)}>
      <svg data-chart width={width} height={height} role="presentation" className="block">
        {(root.children ?? []).map((company) => (
          <g key={company.data.key}>
            <rect
              x={company.x0}
              y={company.y0}
              width={company.x1 - company.x0}
              height={company.y1 - company.y0}
              fill="rgb(var(--c-surface-2))"
            />
            {company.x1 - company.x0 > 60 && (
              <text className="chart-label" x={company.x0 + 4} y={company.y0 + 13} fontWeight={600}>
                {company.data.label} · {format(company.value ?? 0)}
              </text>
            )}
          </g>
        ))}
        {root.leaves().map((leaf) => {
          const w = leaf.x1 - leaf.x0;
          const h = leaf.y1 - leaf.y0;
          const family = leaf.parent?.data.label ?? "";
          const share = total > 0 ? (leaf.value ?? 0) / total : 0;
          return (
            <g
              key={`${leaf.parent?.data.key}-${leaf.data.key}`}
              tabIndex={0}
              className="chart-mark"
              role="button"
              aria-label={`${leaf.data.label} (${family}): ${format(leaf.value ?? 0)}, ${(share * 100).toFixed(1)}% of shown tokens`}
              onPointerEnter={() => setActive(leaf)}
              onFocus={() => setActive(leaf)}
              onBlur={() => setActive(null)}
              onClick={() => onSelect?.(leaf.data.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect?.(leaf.data.key);
                }
              }}
            >
              <rect
                x={leaf.x0}
                y={leaf.y0}
                width={w}
                height={h}
                fill={colorOf(leaf)}
                opacity={active && active !== leaf ? 0.6 : 0.92}
              />
            </g>
          );
        })}
        {/* Leaf captions sit in their own decorative layer, outside the buttons, so each
            button's accessible name is exactly its aria-label (no truncated text inside). */}
        <g aria-hidden="true" pointerEvents="none">
          {root.leaves().map((leaf) => {
            const w = leaf.x1 - leaf.x0;
            const h = leaf.y1 - leaf.y0;
            return (
              <g key={`t-${leaf.parent?.data.key}-${leaf.data.key}`}>
                {w > 70 && h > 26 && (
                  <text
                    x={leaf.x0 + 5}
                    y={leaf.y0 + 14}
                    fill="#ffffff"
                    stroke="#0b0d10"
                    strokeWidth={2.5}
                    paintOrder="stroke"
                    fontSize={11}
                    fontFamily="var(--font-sans)"
                  >
                    {leaf.data.label.length > w / 6.5
                      ? `${leaf.data.label.slice(0, Math.max(3, Math.floor(w / 6.5) - 1))}…`
                      : leaf.data.label}
                  </text>
                )}
                {w > 70 && h > 40 && (
                  <text
                    x={leaf.x0 + 5}
                    y={leaf.y0 + 28}
                    fill="#ffffff"
                    stroke="#0b0d10"
                    strokeWidth={2.5}
                    paintOrder="stroke"
                    fontSize={10.5}
                    fontFamily="var(--font-mono)"
                  >
                    {format(leaf.value ?? 0)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {active && (
        <ChartTooltip
          x={active.x1 - 10}
          y={active.y0}
          width={width}
          title={`${active.ancestors().find((a) => a.depth === 1)?.data.label ?? ""} › ${active.parent?.data.label ?? ""}`}
          rows={[
            {
              key: "v",
              label: active.data.label,
              value: format(active.value ?? 0),
              color: colorOf(active),
            },
          ]}
          footer={`${(((active.value ?? 0) / (total || 1)) * 100).toFixed(1)}% of tokens shown`}
        />
      )}
    </div>
  );
}
