"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, DoubleSide, type LineSegments, type Mesh } from "three";

import { damp, MAX_FRAME_DT } from "../motionMath";
import { FIELD, sceneColors } from "../sceneTheme";
import {
  cellAt,
  gridGeometry,
  heightField,
  lerpToward,
  rampLookup,
  resample,
  surfaceRamp,
} from "../surface";
import type { Cell } from "./Bars";

/**
 * Smooth lit height field of log tokens over day (x) x model rank (z). Heights morph: when the
 * window moves, every vertex eases from its current height toward the new one (the day axis has
 * a fixed vertex count, so any two windows morph). Thin ridgelines trace each model's row.
 */
export function SurfaceMesh({
  heights,
  dark,
  samples,
  subdiv,
  onHover,
}: {
  heights: number[][];
  dark: boolean;
  samples: number;
  subdiv: number;
  onHover?: (cell: Cell | null) => void;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const mesh = useRef<Mesh>(null);
  const rows = heights.length;
  const cols = heights[0]?.length ?? 0;
  const ramp = useMemo(() => rampLookup(surfaceRamp(dark)), [dark]);
  const c = sceneColors(dark);

  const field = useMemo(() => heightField(heights, samples, subdiv), [heights, samples, subdiv]);
  const { nx, nz } = field;

  const geometry = useMemo(() => {
    const g = gridGeometry(nx, nz, FIELD.width, FIELD.depth);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(g.positions, 3));
    geo.setAttribute("uv", new BufferAttribute(g.uvs, 2));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(nx * nz * 3), 3));
    geo.setIndex(new BufferAttribute(g.indices, 1));
    return geo;
  }, [nx, nz]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Ridgelines: one polyline per model row along the resampled day axis.
  const ridge = useMemo(() => {
    const geo = new BufferGeometry();
    const segs = Math.max(0, rows) * Math.max(0, nx - 1);
    geo.setAttribute("position", new BufferAttribute(new Float32Array(segs * 6), 3));
    return geo;
  }, [rows, nx]);
  useEffect(() => () => ridge.dispose(), [ridge]);
  const ridgeTarget = useMemo(() => heights.map((row) => resample(row, nx)), [heights, nx]);

  const current = useRef<{ h: Float32Array; r: Float32Array }>({
    h: new Float32Array(0),
    r: new Float32Array(0),
  });
  /** Set when inputs change; cleared once the mesh has been written at rest. */
  const dirty = useRef(true);
  const rgb = useRef<[number, number, number]>([0, 0, 0]);
  const ridgeFlat = useMemo(() => Float32Array.from(ridgeTarget.flat()), [ridgeTarget]);

  useEffect(() => {
    dirty.current = true;
    invalidate();
  }, [field, ridgeFlat, ramp, geometry, invalidate]);

  const ridgeLine = useRef<LineSegments>(null);

  useFrame((_, delta) => {
    // Mutate the buffers through the scene refs (they are the same objects as the memos).
    const geo = mesh.current?.geometry;
    const ridgeGeo = ridgeLine.current?.geometry;
    if (!geo || !ridgeGeo) return;
    const cur = current.current;
    if (cur.h.length !== field.h.length) cur.h = new Float32Array(field.h.length);
    if (cur.r.length !== ridgeFlat.length) cur.r = new Float32Array(ridgeFlat.length);
    const k = damp(4.5, Math.min(MAX_FRAME_DT, delta));
    const gap = Math.max(lerpToward(cur.h, field.h, k), lerpToward(cur.r, ridgeFlat, k));
    if (gap <= 1e-3 && !dirty.current) return;
    dirty.current = gap > 1e-3;

    const pos = geo.getAttribute("position");
    const col = geo.getAttribute("color");
    if (pos instanceof BufferAttribute && col instanceof BufferAttribute) {
      const p = pos.array;
      const cc = col.array;
      for (let i = 0; i < nx * nz; i++) {
        const h = cur.h[i] ?? 0;
        p[i * 3 + 1] = h * FIELD.maxH;
        const [r, g, b] = ramp(h, rgb.current);
        cc[i * 3] = r;
        cc[i * 3 + 1] = g;
        cc[i * 3 + 2] = b;
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      geo.computeVertexNormals();
    }

    const rp = ridgeGeo.getAttribute("position");
    if (rp instanceof BufferAttribute && rows > 0) {
      const a = rp.array;
      let k2 = 0;
      for (let r = 0; r < rows; r++) {
        const z = rows === 1 ? 0 : (r / (rows - 1) - 0.5) * FIELD.depth;
        for (let x = 0; x < nx - 1; x++) {
          for (const xi of [x, x + 1]) {
            a[k2++] = (xi / (nx - 1) - 0.5) * FIELD.width;
            a[k2++] = (cur.r[r * nx + xi] ?? 0) * FIELD.maxH + 0.015;
            a[k2++] = z;
          }
        }
      }
      rp.needsUpdate = true;
    }

    if (gap > 1e-3) {
      geo.boundingSphere = null;
      invalidate();
    } else {
      geo.computeBoundingSphere();
    }
  });

  const hover = (e: ThreeEvent<PointerEvent>) => {
    if (!e.uv || rows === 0 || cols === 0) return;
    e.stopPropagation();
    onHover?.(cellAt(e.uv.x, e.uv.y, rows, cols));
  };

  return (
    <group>
      <mesh
        ref={mesh}
        geometry={geometry}
        onPointerMove={hover}
        onPointerOut={() => onHover?.(null)}
      >
        <meshStandardMaterial vertexColors roughness={0.5} metalness={0.06} side={DoubleSide} />
      </mesh>
      <lineSegments ref={ridgeLine} geometry={ridge} raycast={() => null}>
        <lineBasicMaterial color={c.ink} transparent opacity={dark ? 0.35 : 0.28} />
      </lineSegments>
    </group>
  );
}
