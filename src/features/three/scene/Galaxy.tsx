"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Object3D,
  type Group,
  type InstancedMesh,
  type Mesh,
} from "three";

import { companyHex } from "@/lib/viz/palette";

import { flattenPlanets, planetPosition, type PlanetRef, type Star } from "../galaxy";
import { MAX_FRAME_DT } from "../motionMath";
import { sceneColors } from "../sceneTheme";

import { SceneHtml } from "./SceneHtml";

const Z: [number, number] = [12, 0];
const dummy = new Object3D();
const tmp = new Color();
const WHITE = new Color("#ffffff");

/** Deterministic star field on a shell around the galaxy (decorative, count from quality). */
function Starfield({ count, radius, color }: { count: number; radius: number; color: string }) {
  const geo = useMemo(() => {
    const pos = new Float32Array(count * 3);
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = radius * (1.6 + rand() * 1.4);
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(a);
      pos[i * 3 + 1] = r * u * 0.6;
      pos[i * 3 + 2] = r * s * Math.sin(a);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    return g;
  }, [count, radius]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <points geometry={geo} raycast={() => null}>
      <pointsMaterial
        color={color}
        size={0.07}
        sizeAttenuation
        transparent
        opacity={0.8}
        fog={false}
      />
    </points>
  );
}

function Orbits({
  stars,
  color,
  opacity,
}: {
  stars: readonly Star[];
  color: string;
  opacity: number;
}) {
  const geo = useMemo(() => {
    const SEG = 72;
    const pts: number[] = [];
    for (const s of stars)
      for (const p of s.planets)
        for (let i = 0; i < SEG; i++) {
          const a0 = (i / SEG) * Math.PI * 2;
          const a1 = ((i + 1) / SEG) * Math.PI * 2;
          pts.push(
            s.position[0] + Math.cos(a0) * p.orbitRadius,
            0,
            s.position[2] + Math.sin(a0) * p.orbitRadius,
            s.position[0] + Math.cos(a1) * p.orbitRadius,
            0,
            s.position[2] + Math.sin(a1) * p.orbitRadius,
          );
        }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pts), 3));
    return g;
  }, [stars]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo} raycast={() => null}>
      <lineBasicMaterial color={color} transparent opacity={opacity} />
    </lineSegments>
  );
}

export interface GalaxyProps {
  stars: readonly Star[];
  dark: boolean;
  particles: number;
  extent: number;
  focusKey: string | null;
  hoverKey: string | null;
  /** Seconds of orbit time; shared with the camera rig so it can follow a moving planet. */
  timeRef: RefObject<number>;
  onHover?: (key: string | null) => void;
  onSelect?: (key: string) => void;
  onSelectStar?: (companyId: string) => void;
}

/**
 * Companies as stars, models as planets. Planets and their "new" rings are two instanced meshes
 * (two draw calls however many models); orbit circles are one line batch. Orbits advance only
 * while the scene runs, so a hidden tab resumes where it left off.
 */
export function Galaxy({
  stars,
  dark,
  particles,
  extent,
  focusKey,
  hoverKey,
  timeRef,
  onHover,
  onSelect,
  onSelectStar,
}: GalaxyProps) {
  const invalidate = useThree((s) => s.invalidate);
  const planets = useRef<InstancedMesh>(null);
  const rings = useRef<InstancedMesh>(null);
  const marker = useRef<Mesh>(null);
  const c = sceneColors(dark);
  const list = useMemo(() => flattenPlanets(stars), [stars]);
  const fresh = useMemo(() => list.filter((p) => p.planet.isNew), [list]);

  useEffect(() => {
    const m = planets.current;
    if (!m) return;
    list.forEach(({ planet }, i) => {
      tmp.set(companyHex(planet.companyId, dark));
      if (planet.key === hoverKey || planet.key === focusKey) tmp.lerp(WHITE, 0.35);
      m.setColorAt(i, tmp);
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    invalidate();
  }, [list, dark, hoverKey, focusKey, invalidate]);

  useFrame((_, delta) => {
    timeRef.current = (timeRef.current ?? 0) + Math.min(MAX_FRAME_DT, delta);
    const t = timeRef.current;
    const m = planets.current;
    if (m) {
      list.forEach(({ star, planet }, i) => {
        const [x, y, z] = planetPosition(star, planet, t);
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(planet.radius);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
      m.boundingSphere = null;
      m.computeBoundingSphere();
    }
    const r = rings.current;
    if (r) {
      fresh.forEach(({ star, planet }, i) => {
        const [x, y, z] = planetPosition(star, planet, t);
        dummy.position.set(x, y, z);
        dummy.rotation.set(Math.PI / 2.4, 0, 0);
        dummy.scale.setScalar(planet.radius * 1.75);
        dummy.updateMatrix();
        r.setMatrixAt(i, dummy.matrix);
      });
      r.instanceMatrix.needsUpdate = true;
    }
    const mk = marker.current;
    const focused = list.find((p) => p.planet.key === focusKey);
    if (mk) {
      mk.visible = Boolean(focused);
      if (focused) {
        const [x, y, z] = planetPosition(focused.star, focused.planet, t);
        mk.position.set(x, y, z);
        mk.scale.setScalar(focused.planet.radius * 2.3);
      }
    }
    // Orbits move continuously: keep frames coming while the gate keeps the loop on demand.
    invalidate();
  });

  const keyOf = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.instanceId === undefined ? null : (list[e.instanceId]?.planet.key ?? null);

  const focused = list.find((p) => p.planet.key === focusKey);
  const hovered = list.find((p) => p.planet.key === hoverKey && p.planet.key !== focusKey);

  return (
    <group>
      <Starfield count={particles} radius={extent} color={dark ? "#8a93a3" : "#a8a397"} />
      <Orbits stars={stars} color={c.line} opacity={dark ? 0.45 : 0.55} />
      {stars.map((s) => (
        <group key={s.companyId} position={s.position}>
          <mesh
            onClick={(e) => {
              e.stopPropagation();
              onSelectStar?.(s.companyId);
            }}
          >
            <sphereGeometry args={[s.radius, 32, 16]} />
            <meshBasicMaterial color={companyHex(s.companyId, dark)} />
          </mesh>
          <mesh raycast={() => null}>
            <sphereGeometry args={[s.radius * 1.45, 32, 16]} />
            <meshBasicMaterial
              color={companyHex(s.companyId, dark)}
              transparent
              opacity={0.16}
              depthWrite={false}
            />
          </mesh>
          <pointLight
            color={companyHex(s.companyId, dark)}
            intensity={dark ? 6 : 3}
            distance={s.extent * 1.4}
            decay={1.4}
          />
          <SceneHtml position={[0, s.radius + 0.55, 0]} center zIndexRange={Z}>
            <span className="scene-label-strong" data-testid="star-label">
              {s.company}
            </span>
          </SceneHtml>
        </group>
      ))}
      <instancedMesh
        ref={planets}
        args={[undefined, undefined, Math.max(1, list.length)]}
        frustumCulled={false}
        onPointerMove={(e) => {
          const key = keyOf(e);
          if (!key) return;
          e.stopPropagation();
          if (key !== hoverKey) onHover?.(key);
        }}
        onPointerOut={() => onHover?.(null)}
        onClick={(e) => {
          const key = keyOf(e);
          if (!key) return;
          e.stopPropagation();
          onSelect?.(key);
        }}
      >
        <sphereGeometry args={[1, 28, 18]} />
        <meshStandardMaterial roughness={0.55} metalness={0.1} />
      </instancedMesh>
      <instancedMesh
        ref={rings}
        args={[undefined, undefined, Math.max(1, fresh.length)]}
        frustumCulled={false}
        visible={fresh.length > 0}
        raycast={() => null}
      >
        <torusGeometry args={[1, 0.07, 10, 48]} />
        <meshBasicMaterial color={c.accent} />
      </instancedMesh>
      <mesh ref={marker} visible={false} raycast={() => null}>
        <torusGeometry args={[1, 0.025, 8, 64]} />
        <meshBasicMaterial color={c.ink} />
      </mesh>
      {focused && <FollowLabel timeRef={timeRef} item={focused} strong />}
      {hovered && <FollowLabel timeRef={timeRef} item={hovered} />}
    </group>
  );
}

/** A DOM label that rides along with a moving planet. */
function FollowLabel({
  item,
  timeRef,
  strong = false,
}: {
  item: PlanetRef;
  timeRef: RefObject<number>;
  strong?: boolean;
}) {
  const group = useRef<Group>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const [x, y, z] = planetPosition(item.star, item.planet, timeRef.current ?? 0);
    g.position.set(x, y + item.planet.radius + 0.35, z);
  });
  return (
    <group ref={group}>
      <SceneHtml center zIndexRange={Z}>
        <span className={strong ? "scene-label-strong" : "scene-label"}>{item.planet.label}</span>
      </SceneHtml>
    </group>
  );
}
