"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useMemo, useState } from "react";

import { compact, longDate } from "@/lib/analytics/format";
import { companyColor } from "@/lib/viz/palette";
import { useDataStore } from "@/stores/dataStore";

import { logHeights, rowColors, type BarGrid } from "./grid";
import { SceneBoundary } from "./SceneBoundary";
import { useSceneGate } from "./useSceneGate";

// three.js stays out of the first-load bundle: it loads only when 3D is allowed.
const HeroScene = dynamic(() => import("./scene/HeroScene"), {
  ssr: false,
  loading: () => <div className="skeleton absolute inset-8" />,
});

/** Static 2D stand-in: the same grid as a flat column skyline (reduced motion / 3D off / lost). */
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
 * "Token Skyline": instanced 3D bars of the last 30 days x top models, height = log tokens,
 * company colours. A dolly-in intro raises the days one by one; hovering reads a bar out and
 * clicking opens that model. When fresh data lands a pulse runs across the newest day.
 * Decorative (aria-hidden): the same numbers are in the leaderboard and its table view.
 * Falls back to the 2D skyline under reduced motion, with 3D off, or if WebGL is lost.
 */
export function TokenSkyline({ grid }: { grid: BarGrid }) {
  const { ref, use3d, running, profile } = useSceneGate<HTMLDivElement>();
  const { resolvedTheme } = useTheme();
  const router = useRouter();
  const dark = resolvedTheme === "dark";
  const pulseKey = useDataStore((s) => s.fetchedAt);
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);
  const [lost, setLost] = useState(false);
  const [settled, setSettled] = useState(false);
  const sized = useMemo<BarGrid>(() => {
    const keep = Math.min(grid.rows.length, profile.heroRows);
    return {
      rows: grid.rows.slice(0, keep),
      dates: grid.dates,
      values: grid.values.slice(0, keep),
    };
  }, [grid, profile.heroRows]);
  const heights = useMemo(() => logHeights(sized.values), [sized]);
  const colors = useMemo(() => rowColors(sized, dark), [sized, dark]);
  const row = hover ? sized.rows[hover.row] : undefined;
  const show3d = use3d && !lost;
  const fallback = <SkylineFallback grid={sized} />;

  return (
    <div
      ref={ref}
      className="relative h-full w-full overflow-hidden"
      aria-hidden="true"
      data-testid="token-skyline"
      data-scene-state={show3d ? (settled ? "ready" : "loading") : "2d"}
      style={{ cursor: row ? "pointer" : undefined }}
    >
      {show3d ? (
        <SceneBoundary fallback={fallback} onError={() => setLost(true)}>
          <HeroScene
            heights={heights}
            colors={colors}
            quality={profile}
            dark={dark}
            running={running}
            pulseKey={pulseKey}
            onHover={setHover}
            onSelect={(cell) => {
              const key = sized.rows[cell.row]?.key;
              if (key) router.push(`/models?m=${encodeURIComponent(key)}`);
            }}
            onContextLost={() => setLost(true)}
            onSettled={() => setSettled(true)}
          />
        </SceneBoundary>
      ) : (
        fallback
      )}
      {show3d && row && hover && (
        <div className="scene-readout pointer-events-none absolute top-3 left-3 max-w-[85%]">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block size-2.5"
              style={{ backgroundColor: companyColor(row.companyId) }}
            />
            <span className="truncate font-semibold">{row.label}</span>
          </div>
          <div className="text-muted">
            {row.company} · {longDate(sized.dates[hover.col])}
          </div>
          <div className="num">
            {compact(sized.values[hover.row]?.[hover.col] ?? 0)} tokens
            <span className="text-muted"> · click to open</span>
          </div>
        </div>
      )}
    </div>
  );
}
