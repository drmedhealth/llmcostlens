"use client";

import { ContactShadows } from "@react-three/drei";
import { useCallback, useMemo, useRef, type Ref } from "react";

import { flattenPlanets, planetPosition, type Star } from "../galaxy";
import type { LogDomain } from "../grid";
import type { QualityProfile } from "../quality";
import {
  FIELD,
  cellPosition,
  presetView,
  sceneColors,
  type CameraPreset,
  type ExplorerMode,
} from "../sceneTheme";
import { AxisLabels } from "./AxisLabels";
import { Bars, type Cell } from "./Bars";
import { CameraRig, type CameraApi, type FollowFn } from "./CameraRig";
import { Galaxy } from "./Galaxy";
import { Stage } from "./Stage";
import { SurfaceMesh } from "./SurfaceMesh";

export interface ExplorerSceneProps {
  mode: ExplorerMode;
  quality: QualityProfile;
  running: boolean;
  dark: boolean;
  /** Reduced motion: camera moves become cuts. */
  instant: boolean;
  preset: CameraPreset;
  /** Bump to re-fly to the same preset. */
  presetNonce: number;
  /** Terrain and surface: rows x days heights (0..1, one log domain for the dataset). */
  heights: number[][];
  rows: { key: string; label: string; color: string }[];
  dates: string[];
  domain: LogDomain | null;
  /** Galaxy. */
  stars: Star[];
  galaxyExtent: number;
  /** Model key in focus (tour or click), or `star:<companyId>` for a whole system. */
  focusKey: string | null;
  hoverKey: string | null;
  onHoverCell: (cell: Cell | null) => void;
  onSelectCell: (cell: Cell) => void;
  onHoverPlanet: (key: string | null) => void;
  onSelectPlanet: (key: string) => void;
  api: Ref<CameraApi>;
  onContextLost: () => void;
  onSettled: () => void;
}

function Floor({ dark }: { dark: boolean }) {
  const c = sceneColors(dark);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} raycast={() => null}>
        <planeGeometry args={[FIELD.width + 1.6, FIELD.depth + 1.6]} />
        <meshBasicMaterial color={c.grid} transparent opacity={dark ? 0.6 : 0.45} />
      </mesh>
      <gridHelper
        args={[FIELD.width + 1.6, 16, c.line, c.grid]}
        position={[0, 0, 0]}
        scale={[1, 1, (FIELD.depth + 1.6) / (FIELD.width + 1.6)]}
        raycast={() => null}
      />
    </group>
  );
}

/**
 * The /terrain canvas. One WebGL context for all three modes: switching mode swaps the scene
 * graph and flies the camera, it never recreates the renderer.
 */
export default function ExplorerScene(props: ExplorerSceneProps) {
  const {
    mode,
    quality,
    running,
    dark,
    instant,
    preset,
    presetNonce,
    heights,
    rows,
    dates,
    domain,
    stars,
    galaxyExtent,
    focusKey,
    hoverKey,
  } = props;
  const time = useRef(0);
  const c = sceneColors(dark);
  const shot = useMemo(() => presetView(mode, preset, galaxyExtent), [mode, preset, galaxyExtent]);
  const planets = useMemo(() => flattenPlanets(stars), [stars]);
  const cols = dates.length;

  const focusCell = useMemo<Cell | null>(() => {
    if (mode !== "terrain" || !focusKey) return null;
    const row = rows.findIndex((r) => r.key === focusKey);
    return row >= 0 && cols > 0 ? { row, col: cols - 1 } : null;
  }, [mode, focusKey, rows, cols]);

  const follow = useCallback<FollowFn>(() => {
    if (!focusKey) return null;
    if (mode === "galaxy") {
      if (focusKey.startsWith("star:")) {
        const star = stars.find((s) => `star:${s.companyId}` === focusKey);
        if (!star) return null;
        const d = star.extent * 1.5 + 2;
        return { target: star.position, offset: [d * 0.55, d * 0.6, d * 0.75] };
      }
      const hit = planets.find((p) => p.planet.key === focusKey);
      if (!hit) return null;
      const r = hit.planet.radius;
      return {
        target: planetPosition(hit.star, hit.planet, time.current),
        offset: [1.4 + r * 5, 1.1 + r * 3.5, 1.9 + r * 6],
      };
    }
    if (mode === "terrain" && focusCell) {
      const [x, z] = cellPosition(focusCell.row, focusCell.col, rows.length, cols);
      const h = (heights[focusCell.row]?.[focusCell.col] ?? 0) * FIELD.maxH;
      return { target: [x, h * 0.6, z], offset: [3.4, 2.6 + h * 0.4, 4.6] };
    }
    return null;
  }, [focusKey, mode, stars, planets, focusCell, rows.length, cols, heights]);

  const focusValid =
    focusKey !== null &&
    (mode === "galaxy"
      ? focusKey.startsWith("star:")
        ? stars.some((s) => `star:${s.companyId}` === focusKey)
        : planets.some((p) => p.planet.key === focusKey)
      : focusCell !== null);
  const followKey = focusValid ? `${mode}:${focusKey}` : null;
  const start = presetView(mode, "iso", galaxyExtent).position;
  const galaxy = mode === "galaxy";

  return (
    <Stage
      quality={quality}
      running={running}
      dark={dark}
      camera={{ position: [start[0] * 1.5, start[1] * 1.5, start[2] * 1.5], fov: 40 }}
      fog={galaxy ? [galaxyExtent * 1.8, galaxyExtent * 5.5] : [17, 44]}
      onContextLost={props.onContextLost}
    >
      {mode === "terrain" && (
        <>
          <Floor dark={dark} />
          <Bars
            heights={heights}
            colors={rows.map((r) => r.color)}
            dark={dark}
            highlight={focusCell}
            onHover={props.onHoverCell}
            onSelect={props.onSelectCell}
          />
          <AxisLabels dates={dates} rows={rows} domain={domain} dark={dark} />
        </>
      )}
      {mode === "surface" && (
        <>
          <Floor dark={dark} />
          <SurfaceMesh
            heights={heights}
            dark={dark}
            samples={quality.surfaceSamples}
            subdiv={quality.surfaceRowSubdiv}
            onHover={props.onHoverCell}
          />
          <AxisLabels dates={dates} rows={rows} domain={domain} dark={dark} align="edge" />
        </>
      )}
      {!galaxy && quality.shadows && (
        <ContactShadows
          position={[0, 0.002, 0]}
          scale={[FIELD.width + 1.6, FIELD.depth + 1.6]}
          resolution={512}
          far={FIELD.maxH}
          blur={2.4}
          opacity={dark ? 0.75 : 0.4}
          color={dark ? "#000000" : c.ink}
        />
      )}
      {galaxy && (
        <Galaxy
          stars={stars}
          dark={dark}
          particles={quality.particles}
          extent={galaxyExtent}
          focusKey={focusKey}
          hoverKey={hoverKey}
          timeRef={time}
          onHover={props.onHoverPlanet}
          onSelect={props.onSelectPlanet}
          onSelectStar={(id) => props.onSelectPlanet(`star:${id}`)}
        />
      )}
      <CameraRig
        shot={shot}
        shotKey={`${mode}:${preset}:${presetNonce}`}
        follow={follow}
        followKey={followKey}
        instant={instant}
        minDistance={galaxy ? 1.5 : 3}
        maxDistance={galaxy ? galaxyExtent * 4 : 40}
        maxPolar={galaxy ? Math.PI - 0.08 : Math.PI / 2.05}
        api={props.api}
        onSettled={props.onSettled}
      />
    </Stage>
  );
}
