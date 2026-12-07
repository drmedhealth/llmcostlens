"use client";

import { ContactShadows } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Vector3 } from "three";

import { INTRO, damp, dollyPosition, orbitPosition, type Vec3, MAX_FRAME_DT } from "../motionMath";
import type { QualityProfile } from "../quality";
import { FIELD, sceneColors } from "../sceneTheme";
import { Bars, type Cell } from "./Bars";
import { Stage } from "./Stage";

const LOOK: Vec3 = [0.8, 0.25, 0.8];
const REST_AZ = 0.72;
const REST_EL = 0.56;
const REST_DIST = 17.2;
const FROM = orbitPosition(LOOK, REST_DIST * 1.9, REST_AZ + 0.55, REST_EL + 0.32);

const look = new Vector3(...LOOK);

/**
 * Intro dolly from far and high to the resting three-quarter view, then a pointer parallax
 * (a few degrees of azimuth/elevation that ease toward the cursor). Renders only while moving.
 */
function HeroCamera({ onDone }: { onDone: () => void }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const t = useRef(0);
  const az = useRef(REST_AZ);
  const el = useRef(REST_EL);
  const pointer = useRef<[number, number]>([0, 0]);
  const done = useRef(false);

  useEffect(() => {
    const dom = gl.domElement;
    const move = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      pointer.current = [
        ((e.clientX - r.left) / r.width) * 2 - 1,
        ((e.clientY - r.top) / r.height) * 2 - 1,
      ];
      invalidate();
    };
    const leave = () => {
      pointer.current = [0, 0];
      invalidate();
    };
    dom.addEventListener("pointermove", move);
    dom.addEventListener("pointerleave", leave);
    return () => {
      dom.removeEventListener("pointermove", move);
      dom.removeEventListener("pointerleave", leave);
    };
  }, [gl, invalidate]);

  useFrame((_, delta) => {
    const dt = Math.min(MAX_FRAME_DT, delta);
    t.current += dt;
    const k = damp(3, dt);
    const goalAz = REST_AZ + pointer.current[0] * 0.14;
    const goalEl = REST_EL - pointer.current[1] * 0.06;
    az.current += (goalAz - az.current) * k;
    el.current += (goalEl - el.current) * k;
    const rest = orbitPosition(LOOK, REST_DIST, az.current, el.current);
    const intro = t.current < INTRO.dolly;
    const p = intro ? dollyPosition(t.current, FROM, rest) : rest;
    camera.position.set(p[0], p[1], p[2]);
    camera.lookAt(look);
    const settling = Math.abs(goalAz - az.current) > 1e-4 || Math.abs(goalEl - el.current) > 1e-4;
    if (intro || settling) invalidate();
    else if (!done.current) {
      done.current = true;
      onDone();
    }
  });
  return null;
}

export interface HeroSceneProps {
  heights: number[][];
  colors: string[];
  quality: QualityProfile;
  dark: boolean;
  running: boolean;
  pulseKey: string | null;
  onHover: (cell: Cell | null) => void;
  onSelect: (cell: Cell) => void;
  onContextLost: () => void;
  onSettled: () => void;
}

/** The overview hero: "Token Skyline". Decorative; the parent marks it aria-hidden. */
export default function HeroScene({
  heights,
  colors,
  quality,
  dark,
  running,
  pulseKey,
  onHover,
  onSelect,
  onContextLost,
  onSettled,
}: HeroSceneProps) {
  const c = sceneColors(dark);
  const ready = useRef({ camera: false, bars: false });
  const check = () => {
    if (ready.current.camera && ready.current.bars) onSettled();
  };
  return (
    <Stage
      quality={quality}
      running={running}
      dark={dark}
      camera={{ position: [FROM[0], FROM[1], FROM[2]], fov: 34 }}
      fog={[17, 40]}
      onContextLost={onContextLost}
    >
      <HeroCamera
        onDone={() => {
          ready.current.camera = true;
          check();
        }}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} raycast={() => null}>
        <planeGeometry args={[FIELD.width + 1.2, FIELD.depth + 1.2]} />
        <meshBasicMaterial color={c.grid} transparent opacity={dark ? 0.55 : 0.4} />
      </mesh>
      <Bars
        heights={heights}
        colors={colors}
        dark={dark}
        intro
        pulseKey={pulseKey}
        onHover={onHover}
        onSelect={onSelect}
        onSettled={() => {
          ready.current.bars = true;
          check();
        }}
      />
      {quality.shadows && (
        <ContactShadows
          position={[0, 0.002, 0]}
          scale={[FIELD.width + 1.2, FIELD.depth + 1.2]}
          resolution={512}
          far={FIELD.maxH}
          blur={2.2}
          opacity={dark ? 0.75 : 0.4}
          color={dark ? "#000000" : c.ink}
        />
      )}
    </Stage>
  );
}
