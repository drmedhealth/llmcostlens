"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { Spherical, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { easeInOutCubic, type Vec3, MAX_FRAME_DT } from "../motionMath";

export interface CameraApi {
  /** Orbit by angles in radians (keyboard). */
  orbit: (dAzimuth: number, dPolar: number) => void;
  /** Multiply the distance to the target (<1 = closer). */
  zoom: (factor: number) => void;
  /** Fly back to the current preset. */
  reset: () => void;
}

export interface Shot {
  position: Vec3;
  target: Vec3;
}

/** Where to look and from which side, recomputed every frame (planets move). */
export type FollowFn = () => { target: Vec3; offset: Vec3 } | null;

interface Flight {
  fromPos: Vector3;
  fromTarget: Vector3;
  t: number;
  duration: number;
  to: () => Shot;
}

const v1 = new Vector3();
const v2 = new Vector3();
const sph = new Spherical();

/**
 * Orbit controls plus scripted camera moves: smooth fly-to between presets and focus targets
 * (ease-in-out over ~1.4 s), and a follow lock that carries the camera along with a moving
 * planet while the user can still orbit around it. With `instant` (reduced motion) every move
 * is a cut. Dragging cancels a flight in progress.
 */
export function CameraRig({
  shot,
  shotKey,
  follow,
  followKey,
  instant,
  minDistance,
  maxDistance,
  maxPolar = Math.PI / 2.05,
  api,
  onSettled,
}: {
  shot: Shot;
  /** Changing this starts a flight to `shot`. */
  shotKey: string;
  follow: FollowFn | null;
  /** Changing this starts a flight to the follow target (null key = no follow). */
  followKey: string | null;
  instant: boolean;
  minDistance: number;
  maxDistance: number;
  maxPolar?: number;
  api: Ref<CameraApi>;
  /** Called when a flight lands (scene ready for a screenshot / announcement). */
  onSettled?: () => void;
}) {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const flight = useRef<Flight | null>(null);
  const lastFollow = useRef<Vector3 | null>(null);
  const shotRef = useRef(shot);
  const followRef = useRef(follow);
  const settledRef = useRef(onSettled);

  useEffect(() => {
    shotRef.current = shot;
    followRef.current = follow;
    settledRef.current = onSettled;
  });

  const start = (to: () => Shot) => {
    const c = controls.current;
    if (!c) return;
    if (instant) {
      const s = to();
      camera.position.set(...s.position);
      c.target.set(...s.target);
      c.update();
      flight.current = null;
      invalidate();
      settledRef.current?.();
      return;
    }
    flight.current = {
      fromPos: camera.position.clone(),
      fromTarget: c.target.clone(),
      t: 0,
      duration: 1.4,
      to,
    };
    invalidate();
  };

  const followShot = (): Shot | null => {
    const f = followRef.current?.();
    if (!f) return null;
    return {
      target: f.target,
      position: [f.target[0] + f.offset[0], f.target[1] + f.offset[1], f.target[2] + f.offset[2]],
    };
  };

  useEffect(() => {
    if (followKey) return;
    lastFollow.current = null;
    start(() => shotRef.current);
    // start() reads refs; re-run only when the requested shot changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey, followKey]);

  useEffect(() => {
    if (!followKey) return;
    lastFollow.current = null;
    start(() => followShot() ?? shotRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followKey]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const cancel = () => {
      flight.current = null;
    };
    c.addEventListener("start", cancel);
    return () => c.removeEventListener("start", cancel);
  }, []);

  useImperativeHandle(api, () => ({
    orbit: (dAz, dPol) => {
      const c = controls.current;
      if (!c) return;
      flight.current = null;
      v1.copy(camera.position).sub(c.target);
      sph.setFromVector3(v1);
      sph.theta += dAz;
      sph.phi = Math.min(maxPolar, Math.max(0.08, sph.phi + dPol));
      v1.setFromSpherical(sph);
      camera.position.copy(c.target).add(v1);
      c.update();
      invalidate();
    },
    zoom: (factor) => {
      const c = controls.current;
      if (!c) return;
      flight.current = null;
      v1.copy(camera.position).sub(c.target);
      const d = Math.min(maxDistance, Math.max(minDistance, v1.length() * factor));
      v1.setLength(d);
      camera.position.copy(c.target).add(v1);
      c.update();
      invalidate();
    },
    reset: () => start(() => shotRef.current),
  }));

  useFrame((_, delta) => {
    const c = controls.current;
    if (!c) return;
    const f = flight.current;
    if (f) {
      f.t += Math.min(MAX_FRAME_DT, delta);
      const k = easeInOutCubic(f.t / f.duration);
      const to = f.to();
      v1.set(...to.position);
      v2.set(...to.target);
      camera.position.lerpVectors(f.fromPos, v1, k);
      c.target.lerpVectors(f.fromTarget, v2, k);
      c.update();
      if (f.t >= f.duration) {
        flight.current = null;
        settledRef.current?.();
      }
      invalidate();
      if (followKey) lastFollow.current = v2.clone();
      return;
    }
    // Follow lock: move camera and target by the planet's motion since the last frame.
    if (followKey) {
      const s = followShot();
      if (s) {
        v2.set(...s.target);
        if (lastFollow.current) {
          v1.copy(v2).sub(lastFollow.current);
          camera.position.add(v1);
          c.target.add(v1);
          c.update();
        }
        lastFollow.current = v2.clone();
      }
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={!instant}
      dampingFactor={0.08}
      maxPolarAngle={maxPolar}
      minDistance={minDistance}
      maxDistance={maxDistance}
    />
  );
}
