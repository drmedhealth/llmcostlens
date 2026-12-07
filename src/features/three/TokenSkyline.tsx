"use client";

import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useMemo, useState } from "react";

import { compact } from "@/lib/analytics/format";
import { companyColor } from "@/lib/viz/palette";

import { logHeights, rowColors, type BarGrid } from "./grid";
import { useSceneGate } from "./useSceneGate";

// three.js stays out of the first-load bundle: it loads only when 3D is allowed.
const SkylineScene = dynamic(() => import("./BarFieldScene").then((m) => m.SkylineScene), {
  ssr: false,
  loading: () => <div className="skeleton absolute inset-8" />,
});

/** Static 2D stand-in: the same grid as a flat column skyline (reduced motion / 3D off). */
export function SkylineFallback({ grid }: { grid: BarGrid }) {
  const heights = logHeights(grid.values);
  const cols = grid.dates.length;
  const rows = grid.rows.length;
  const w = 600;
  const h = 300;
  const cw = w / Math.max(1, cols);
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-full w-full"
      data-testid="skyline-2d"
      role="presentation"
    >
      {heights.map((row, r) =>
        row.map((v, c) => {
          const depth = (rows - 1 - r) / Math.max(1, rows);
          const bh = v * (h * 0.62);
          const x = c * cw + depth * 34;
          const y = h - 12 - depth * 120 - bh;
          return (
            <rect
              key={`${r}-${c}`}
              x={x}
              y={y}
              width={Math.max(1, cw - 2)}
              height={Math.max(0, bh)}
              fill={companyColor(grid.rows[r]?.companyId ?? "")}
              opacity={0.35 + 0.65 * (1 - depth)}
            />
          );
        }),
      )}
    </svg>
  );
}

/**
 * "Token Skyline": instanced 3D bar terrain of the last 30 days x top models, height = log
 * tokens, company colours, slow orbit and a hover readout. Decorative (aria-hidden): the same
 * numbers are in the leaderboard and its table view.
 */
export function TokenSkyline({ grid }: { grid: BarGrid }) {
  const { ref, use3d, running, quality } = useSceneGate<HTMLDivElement>();
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);
  const sized = useMemo<BarGrid>(() => {
    const keep = quality === "low" ? 8 : grid.rows.length;
    return {
      rows: grid.rows.slice(0, keep),
      dates: grid.dates,
      values: grid.values.slice(0, keep),
    };
  }, [grid, quality]);
  const heights = useMemo(() => logHeights(sized.values), [sized]);
  const colors = useMemo(() => rowColors(sized, dark), [sized, dark]);
  const row = hover ? sized.rows[hover.row] : undefined;

  return (
    <div
      ref={ref}
      className="relative h-full w-full"
      aria-hidden="true"
      data-testid="token-skyline"
    >
      {use3d ? (
        <SkylineScene
          heights={heights}
          colors={colors}
          onHover={setHover}
          animate
          dark={dark}
          running={running}
        />
      ) : (
        <SkylineFallback grid={sized} />
      )}
      {row && hover && (
        <div className="pointer-events-none absolute top-3 left-3 rounded-xs border border-ink/70 bg-surface px-2.5 py-1.5 font-mono text-[11px]">
          <span className="font-semibold text-ink">{row.label}</span>
          <span className="text-muted"> · {sized.dates[hover.col]} · </span>
          <span className="text-ink">
            {compact(sized.values[hover.row]?.[hover.col] ?? 0)} tokens
          </span>
        </div>
      )}
    </div>
  );
}
