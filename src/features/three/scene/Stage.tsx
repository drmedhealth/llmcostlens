"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, type ReactNode } from "react";

import type { QualityProfile } from "../quality";
import { sceneColors } from "../sceneTheme";

/**
 * Lab lighting: a warm key from high front-right, a cool low fill from the left, a cyan rim from
 * behind that separates silhouettes from the fog, and a hemisphere bounce instead of flat ambient.
 */
export function LabLights({ dark }: { dark: boolean }) {
  const c = sceneColors(dark);
  return (
    <>
      <hemisphereLight
        args={[dark ? "#c9d6ff" : "#ffffff", dark ? "#0b0d10" : "#d9d3c4", dark ? 0.55 : 0.95]}
      />
      <directionalLight position={[7, 11, 6]} intensity={dark ? 2.1 : 1.7} color="#fff2df" />
      <directionalLight position={[-9, 3.5, 4]} intensity={dark ? 0.4 : 0.55} color="#dbe6ff" />
      <directionalLight position={[-3, 6, -11]} intensity={dark ? 1.5 : 0.75} color={c.rim} />
    </>
  );
}

/** Renders one frame when the gate opens again (frameloop "never" -> "demand"). */
function Wake({ running }: { running: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (running) invalidate();
  }, [running, invalidate]);
  return null;
}

export interface StageProps {
  quality: QualityProfile;
  /** Visible and tab shown: render on demand. Otherwise the loop is stopped entirely. */
  running: boolean;
  dark: boolean;
  camera: { position: [number, number, number]; fov: number };
  fog: [near: number, far: number];
  /** WebGL context lost: the parent swaps in the 2D view. */
  onContextLost: () => void;
  children: ReactNode;
}

/**
 * Shared canvas: transparent over the panel surface, fog in that surface colour, dpr from the
 * quality setting (capped at 1.75), frameloop "demand" (scenes invalidate only while something
 * moves) and "never" when offscreen or the tab is hidden.
 */
export function Stage({
  quality,
  running,
  dark,
  camera,
  fog,
  onContextLost,
  children,
}: StageProps) {
  const c = sceneColors(dark);
  return (
    <Canvas
      frameloop={running ? "demand" : "never"}
      dpr={quality.dpr}
      camera={{ position: camera.position, fov: camera.fov, near: 0.1, far: 400 }}
      gl={{ antialias: quality.antialias, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener(
          "webglcontextlost",
          (event) => {
            event.preventDefault();
            onContextLost();
          },
          { once: true },
        );
      }}
    >
      <fog attach="fog" args={[c.surface, fog[0], fog[1]]} />
      <LabLights dark={dark} />
      <Wake running={running} />
      {children}
    </Canvas>
  );
}
