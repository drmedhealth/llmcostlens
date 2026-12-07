"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { Color, Object3D, type Group, type InstancedMesh } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

export interface FieldProps {
  /** heights[row][col] in 0..1 */
  heights: number[][];
  colors: string[];
  onHover?: (cell: { row: number; col: number } | null) => void;
  /** Allow motion (orbit, height easing). False = static frame. */
  animate: boolean;
}

const SPACING = 0.32;
const BAR = 0.24;
const MAX_H = 3.2;

function BarField({ heights, colors, onHover, animate }: FieldProps) {
  const mesh = useRef<InstancedMesh>(null);
  const rows = heights.length;
  const cols = heights[0]?.length ?? 0;
  const count = rows * cols;
  const current = useRef<Float32Array>(new Float32Array(0));
  const dummy = useMemo(() => new Object3D(), []);
  const { invalidate } = useThree();

  const target = useMemo(() => {
    const t = new Float32Array(count);
    heights.forEach((row, r) => row.forEach((h, c) => (t[r * cols + c] = h)));
    return t;
  }, [heights, count, cols]);

  useEffect(() => {
    if (current.current.length !== count)
      current.current = animate ? new Float32Array(count) : Float32Array.from(target);
    if (!animate) current.current = Float32Array.from(target);
    const m = mesh.current;
    if (!m) return;
    const color = new Color();
    for (let r = 0; r < rows; r++) {
      color.set(colors[r] ?? "#888888");
      for (let c = 0; c < cols; c++) m.setColorAt(r * cols + c, color);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    invalidate();
  }, [colors, rows, cols, count, target, animate, invalidate]);

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    const cur = current.current;
    let moving = false;
    const k = animate ? Math.min(1, delta * 4) : 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const goal = target[i] ?? 0;
        const now = cur[i] ?? 0;
        const next = now + (goal - now) * k;
        if (Math.abs(goal - next) > 0.001) moving = true;
        cur[i] = next;
        const h = Math.max(0.001, next * MAX_H);
        dummy.position.set((c - cols / 2) * SPACING, h / 2, (r - rows / 2) * SPACING * 1.6);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      }
    }
    m.instanceMatrix.needsUpdate = true;
    if (moving) invalidate();
  });

  const hover = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    onHover?.({ row: Math.floor(e.instanceId / cols), col: e.instanceId % cols });
  };

  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, Math.max(1, count)]}
      onPointerMove={hover}
      onPointerOut={() => onHover?.(null)}
    >
      <boxGeometry args={[BAR, 1, BAR * 1.4]} />
      <meshStandardMaterial roughness={0.55} metalness={0.1} />
    </instancedMesh>
  );
}

function Orbit({ animate, children }: { animate: boolean; children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    if (animate && group.current) group.current.rotation.y += delta * 0.08;
  });
  return <group ref={group}>{children}</group>;
}

function Floor({ size, dark }: { size: number; dark: boolean }) {
  return (
    <gridHelper
      args={[
        size,
        Math.round(size / 0.32),
        dark ? "#2a3039" : "#c9c4b8",
        dark ? "#1c2128" : "#ddd8cc",
      ]}
    />
  );
}

/** Hero: slowly orbiting skyline. Decorative; the parent marks it aria-hidden. */
export function SkylineScene({
  heights,
  colors,
  onHover,
  animate,
  dark,
  running,
}: FieldProps & { dark: boolean; running: boolean }) {
  return (
    <Canvas
      frameloop={running ? "always" : "demand"}
      dpr={[1, 1.75]}
      camera={{ position: [6.5, 5.2, 7.5], fov: 38 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[5, 9, 4]} intensity={1.5} />
      <directionalLight position={[-6, 4, -3]} intensity={0.4} color="#38d6f5" />
      <Orbit animate={animate && running}>
        <group position={[0, -1.4, 0]}>
          <BarField heights={heights} colors={colors} onHover={onHover} animate={animate} />
          <Floor size={12} dark={dark} />
        </group>
      </Orbit>
    </Canvas>
  );
}

export type CameraPreset = "iso" | "front" | "top" | "side";
const PRESETS: Record<CameraPreset, [number, number, number]> = {
  iso: [9, 7, 10],
  front: [0, 3.5, 13],
  top: [0.01, 15, 0.01],
  side: [14, 3.5, 0],
};

function CameraRig({
  preset,
  controls,
}: {
  preset: CameraPreset;
  controls: RefObject<OrbitControlsImpl | null>;
}) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    const [x, y, z] = PRESETS[preset];
    camera.position.set(x, y, z);
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
    invalidate();
  }, [preset, camera, controls, invalidate]);
  return null;
}

/** Full interactive terrain: orbit/zoom/pan with the mouse, presets and keyboard from the parent. */
export function TerrainScene({
  heights,
  colors,
  onHover,
  animate,
  dark,
  preset,
  controls,
  running,
}: FieldProps & {
  dark: boolean;
  preset: CameraPreset;
  controls: RefObject<OrbitControlsImpl | null>;
  running: boolean;
}) {
  return (
    <Canvas
      frameloop={running ? "always" : "demand"}
      dpr={[1, 2]}
      camera={{ position: PRESETS.iso, fov: 40 }}
      gl={{ antialias: true, alpha: true }}
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[6, 10, 5]} intensity={1.6} />
      <directionalLight position={[-6, 4, -4]} intensity={0.45} color="#38d6f5" />
      <group position={[0, -1.2, 0]}>
        <BarField heights={heights} colors={colors} onHover={onHover} animate={animate} />
        <Floor size={24} dark={dark} />
      </group>
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping={animate}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={3}
        maxDistance={40}
      />
      <CameraRig preset={preset} controls={controls} />
    </Canvas>
  );
}
