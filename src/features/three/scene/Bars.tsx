"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  Color,
  EdgesGeometry,
  Object3D,
  type InstancedMesh,
  type LineSegments,
} from "three";

import { SPRINGS } from "@/components/motion/presets";

import { rippleAt, riseDelay, springStep, MAX_FRAME_DT } from "../motionMath";
import { FIELD, barSize, cellPosition, sceneColors } from "../sceneTheme";

export interface Cell {
  row: number;
  col: number;
}

export interface BarsProps {
  /** heights[row][col] in 0..1 */
  heights: number[][];
  /** Hex per row (company colour). */
  colors: string[];
  dark: boolean;
  /** Stagger the first rise day by day (hero intro). Otherwise every bar springs together. */
  intro?: boolean;
  /** Any change after mount starts the "live pulse" ripple across the newest day. */
  pulseKey?: string | null;
  /** Bar to outline (tour / focus), besides the hovered one. */
  highlight?: Cell | null;
  onHover?: (cell: Cell | null) => void;
  onSelect?: (cell: Cell) => void;
  /** Called once when every bar has settled after the first rise. */
  onSettled?: () => void;
}

const dummy = new Object3D();
const tmp = new Color();
const WHITE = new Color("#ffffff");

/**
 * Instanced bar field: one draw call for every bar. Each bar is a damped spring toward its log
 * height (one Float32Array pair, no per-bar objects). The loop only asks for frames while a
 * spring or the ripple is still moving.
 */
export function Bars({
  heights,
  colors,
  dark,
  intro = false,
  pulseKey = null,
  highlight = null,
  onHover,
  onSelect,
  onSettled,
}: BarsProps) {
  const mesh = useRef<InstancedMesh>(null);
  const outline = useRef<LineSegments>(null);
  const invalidate = useThree((s) => s.invalidate);
  const rows = heights.length;
  const cols = heights[0]?.length ?? 0;
  const count = rows * cols;
  const [bw, bd] = barSize(rows, cols);

  const x = useRef(new Float32Array(0));
  const v = useRef(new Float32Array(0));
  const clock = useRef(0);
  const pulseStart = useRef(-1);
  const firstPulse = useRef(pulseKey);
  const settledOnce = useRef(false);
  const introOn = useRef(intro);
  const hovered = useRef<Cell | null>(null);

  const target = useMemo(() => {
    const t = new Float32Array(count);
    heights.forEach((row, r) => row.forEach((h, c) => (t[r * cols + c] = h)));
    return t;
  }, [heights, count, cols]);

  const edges = useMemo(() => new EdgesGeometry(new BoxGeometry(1, 1, 1)), []);
  useEffect(() => () => edges.dispose(), [edges]);

  const paint = () => {
    const m = mesh.current;
    if (!m) return;
    for (let r = 0; r < rows; r++) {
      const base = colors[r] ?? "#888888";
      for (let c = 0; c < cols; c++) {
        tmp.set(base);
        const h = hovered.current;
        const lit =
          (h && h.row === r && h.col === c) ||
          (highlight && highlight.row === r && highlight.col === c);
        if (lit) tmp.lerp(WHITE, dark ? 0.45 : 0.3);
        m.setColorAt(r * cols + c, tmp);
      }
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  };

  useEffect(() => {
    paint();
    invalidate();
    // paint reads refs and props captured this render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors, rows, cols, highlight, dark, invalidate]);

  useEffect(() => {
    invalidate();
  }, [target, invalidate]);

  useEffect(() => {
    if (pulseKey !== firstPulse.current) {
      firstPulse.current = pulseKey;
      pulseStart.current = clock.current;
      invalidate();
    }
  }, [pulseKey, invalidate]);

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m || count === 0) return;
    const dt = Math.min(MAX_FRAME_DT, delta);
    clock.current += dt;
    const t = clock.current;
    // The grid changed shape (filter, span): springs restart from the floor.
    if (x.current.length !== count) {
      x.current = new Float32Array(count);
      v.current = new Float32Array(count);
    }
    const xs = x.current;
    const vs = v.current;
    const pulseT = pulseStart.current >= 0 ? t - pulseStart.current : -1;
    let moving = false;
    const { stiffness, damping } = SPRINGS.rise;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const waiting = introOn.current && t < riseDelay(c, cols);
        const goal = waiting ? 0 : (target[i] ?? 0);
        const s = springStep({ x: xs[i] ?? 0, v: vs[i] ?? 0 }, goal, dt, stiffness, damping);
        xs[i] = s.x;
        vs[i] = s.v;
        if (waiting || Math.abs(s.x - goal) > 5e-4 || Math.abs(s.v) > 5e-4) moving = true;
        const ripple = pulseT >= 0 ? rippleAt(pulseT, r, c, rows, cols) : 0;
        const h = Math.max(0.002, Math.max(0, s.x) * FIELD.maxH * (1 + ripple));
        const [px, pz] = cellPosition(r, c, rows, cols);
        dummy.position.set(px, h / 2, pz);
        dummy.scale.set(bw, h, bd);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      }
    }
    m.instanceMatrix.needsUpdate = true;
    if (pulseT > 2) pulseStart.current = -1;
    else if (pulseT >= 0) moving = true;

    const o = outline.current;
    const focus = hovered.current ?? highlight;
    if (o) {
      o.visible = Boolean(focus);
      if (focus) {
        const i = focus.row * cols + focus.col;
        const h = Math.max(0.002, Math.max(0, xs[i] ?? 0) * FIELD.maxH);
        const [px, pz] = cellPosition(focus.row, focus.col, rows, cols);
        o.position.set(px, h / 2, pz);
        o.scale.set(bw * 1.12, h + 0.04, bd * 1.12);
      }
    }

    if (moving) {
      // Raycasts use the bounding sphere: recompute it once things stop, not every frame.
      m.boundingSphere = null;
      invalidate();
    } else {
      if (!m.boundingSphere) m.computeBoundingSphere();
      if (introOn.current) introOn.current = false;
      if (!settledOnce.current) {
        settledOnce.current = true;
        onSettled?.();
      }
    }
  });

  const cellOf = (e: ThreeEvent<PointerEvent | MouseEvent>): Cell | null =>
    e.instanceId === undefined
      ? null
      : { row: Math.floor(e.instanceId / cols), col: e.instanceId % cols };

  const c = sceneColors(dark);
  return (
    <group>
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, Math.max(1, count)]}
        frustumCulled={false}
        onPointerMove={(e) => {
          const cell = cellOf(e);
          if (!cell) return;
          e.stopPropagation();
          const h = hovered.current;
          if (h && h.row === cell.row && h.col === cell.col) return;
          hovered.current = cell;
          paint();
          invalidate();
          onHover?.(cell);
        }}
        onPointerOut={() => {
          hovered.current = null;
          paint();
          invalidate();
          onHover?.(null);
        }}
        onClick={(e) => {
          const cell = cellOf(e);
          if (!cell) return;
          e.stopPropagation();
          onSelect?.(cell);
        }}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.42} metalness={0.08} />
      </instancedMesh>
      <lineSegments ref={outline} geometry={edges} visible={false} raycast={() => null}>
        <lineBasicMaterial color={c.ink} />
      </lineSegments>
    </group>
  );
}
