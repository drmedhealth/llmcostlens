"use client";

import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry } from "three";

import { compact, shortDate } from "@/lib/analytics/format";

import { logTicks, type LogDomain } from "../grid";
import { FIELD, cellPosition, sceneColors } from "../sceneTheme";

import { SceneHtml } from "./SceneHtml";

/** DOM labels stay above the canvas but below site chrome (drei's default is ~16M). */
const Z: [number, number] = [12, 0];

/**
 * 3D axes for the bar terrain and the surface: day ticks along the front edge, model names down
 * the left edge, log-decade token ticks up the back-left corner. Labels are DOM (drei <SceneHtml>),
 * so they use the site's self-hosted fonts: no troika font fetch from a CDN (CSP font-src 'self').
 */
export function AxisLabels({
  dates,
  rows,
  domain,
  dark,
  align = "cell",
}: {
  dates: readonly string[];
  rows: readonly { key: string; label: string; color: string }[];
  domain: LogDomain | null;
  dark: boolean;
  /** "cell": bars centred in cells; "edge": surface vertices run edge to edge. */
  align?: "cell" | "edge";
}) {
  const c = sceneColors(dark);
  const cols = dates.length;
  const n = rows.length;
  const halfW = FIELD.width / 2;
  const halfD = FIELD.depth / 2;

  const dateTicks = useMemo(() => {
    if (cols === 0) return [];
    const count = Math.min(6, cols);
    const idx = new Set<number>();
    for (let i = 0; i < count; i++) idx.add(Math.round((i / Math.max(1, count - 1)) * (cols - 1)));
    return [...idx].map((col) => ({ col, label: shortDate(dates[col] ?? "") }));
  }, [dates, cols]);

  const yTicks = useMemo(() => (domain ? logTicks(domain, 5) : []), [domain]);
  // At most eight model names on the edge; the hover readout names every row.
  const rowStep = Math.max(1, Math.ceil(n / 8));
  const xAt = (col: number) =>
    align === "edge"
      ? (cols > 1 ? col / (cols - 1) - 0.5 : 0) * FIELD.width
      : cellPosition(0, col, 1, cols)[0];
  const zAt = (row: number) =>
    align === "edge"
      ? (n > 1 ? row / (n - 1) - 0.5 : 0) * FIELD.depth
      : cellPosition(row, 0, n, 1)[1];

  const axes = useMemo(() => {
    const pts: number[] = [];
    const seg = (a: number[], b: number[]) => pts.push(...a, ...b);
    seg([-halfW, 0, halfD + 0.05], [halfW, 0, halfD + 0.05]);
    seg([-halfW - 0.05, 0, -halfD], [-halfW - 0.05, 0, halfD]);
    seg([-halfW - 0.05, 0, -halfD], [-halfW - 0.05, FIELD.maxH, -halfD]);
    for (const t of yTicks)
      seg([-halfW - 0.05, t.h * FIELD.maxH, -halfD], [-halfW - 0.25, t.h * FIELD.maxH, -halfD]);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pts), 3));
    return g;
  }, [halfW, halfD, yTicks]);
  useEffect(() => () => axes.dispose(), [axes]);

  return (
    <group>
      <lineSegments geometry={axes} raycast={() => null}>
        <lineBasicMaterial color={c.line} />
      </lineSegments>
      {dateTicks.map(({ col, label }) => {
        return (
          <SceneHtml key={`d-${col}`} position={[xAt(col), 0, halfD + 0.55]} center zIndexRange={Z}>
            <span className="scene-label">{label}</span>
          </SceneHtml>
        );
      })}
      <SceneHtml position={[halfW + 0.6, 0, halfD + 0.55]} center zIndexRange={Z}>
        <span className="scene-label-strong">day →</span>
      </SceneHtml>
      {rows.map((r, i) => {
        if (i % rowStep !== 0) return null;
        return (
          <SceneHtml key={`r-${r.key}`} position={[-halfW - 0.3, 0, zAt(i)]} zIndexRange={Z}>
            <span className="scene-label inline-flex -translate-x-full -translate-y-1/2 items-center gap-1">
              <span
                aria-hidden
                className="inline-block size-2"
                style={{ backgroundColor: r.color }}
              />
              {i + 1}. {r.label}
            </span>
          </SceneHtml>
        );
      })}
      {yTicks.map((t) => (
        <SceneHtml
          key={`y-${t.value}`}
          position={[-halfW - 0.3, t.h * FIELD.maxH, -halfD]}
          zIndexRange={Z}
        >
          <span className="scene-label inline-block -translate-x-full -translate-y-1/2">
            {compact(t.value)}
          </span>
        </SceneHtml>
      ))}
      <SceneHtml position={[-halfW - 0.3, FIELD.maxH + 0.45, -halfD]} zIndexRange={Z}>
        <span className="scene-label-strong inline-block -translate-x-1/2 -translate-y-1/2">
          tokens/day (log)
        </span>
      </SceneHtml>
    </group>
  );
}
