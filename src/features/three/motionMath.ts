/**
 * Frame-rate independent motion maths for the 3D scenes. Pure functions, no three.js, so they are
 * unit-tested and stay out of the first-load bundle.
 */

export type Vec3 = readonly [number, number, number];

/**
 * Longest frame step the scenes simulate (s). Big enough that a slow device keeps real-time
 * pacing (springs sub-step, flights are time-eased), small enough that resuming after a pause
 * does not jump.
 */
export const MAX_FRAME_DT = 0.25;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const easeOutCubic = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;

export const easeInOutCubic = (t: number) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

export function lerp3(a: Vec3, b: Vec3, t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Exponential smoothing factor for `dt` seconds so a follower closes `1 - e^(-rate*dt)` of the gap
 * per frame: the same feel at 30, 60 or 144 fps.
 */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * Math.max(0, dt));
}

export interface SpringState {
  x: number;
  v: number;
}

/**
 * One semi-implicit Euler step of a damped spring toward `target` (unit mass). Sub-steps long
 * frames so a dropped frame cannot make the spring explode.
 */
export function springStep(
  s: SpringState,
  target: number,
  dt: number,
  stiffness: number,
  damping: number,
): SpringState {
  let { x, v } = s;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    v += (-stiffness * (x - target) - damping * v) * h;
    x += v * h;
  }
  return { x, v };
}

export function springSettled(s: SpringState, target: number, eps = 1e-3): boolean {
  return Math.abs(s.x - target) < eps && Math.abs(s.v) < eps;
}

/** Hero intro timing, seconds. The camera dollies in while the days rise oldest to newest. */
export const INTRO = { dolly: 2.2, firstRise: 0.45, stagger: 0.045 } as const;

/** When column `col` (0 = oldest day) starts rising. */
export function riseDelay(col: number, cols: number, stagger: number = INTRO.stagger): number {
  if (cols <= 1) return INTRO.firstRise;
  // Long windows compress the stagger so the whole rise fits in about 1.6 s.
  const per = Math.min(stagger, 1.6 / (cols - 1));
  return INTRO.firstRise + clamp(col, 0, cols - 1) * per;
}

/**
 * The "live pulse": a damped wave that runs along the newest day (row by row) when fresh data
 * arrives, leaking a little into the previous days. Returns a height multiplier offset (0 = rest).
 */
export function rippleAt(
  t: number,
  row: number,
  col: number,
  rows: number,
  cols: number,
  duration = 1.8,
): number {
  if (t < 0 || t > duration || cols === 0) return 0;
  const age = cols - 1 - col;
  if (age > 3) return 0;
  const front = (t / duration) * (rows + 4);
  const d = front - row;
  if (d < 0) return 0;
  const envelope = Math.exp(-d / 3) * (1 - t / duration);
  return 0.22 * Math.sin(d * 1.4) * envelope * (1 - age / 4);
}

/** Camera dolly for the intro: from far and high to the resting position, ease-out. */
export function dollyPosition(t: number, from: Vec3, to: Vec3, duration: number = INTRO.dolly) {
  return lerp3(from, to, easeOutCubic(duration > 0 ? t / duration : 1));
}

/** Position a camera `distance` away from `target` at the given azimuth/elevation (radians). */
export function orbitPosition(
  target: Vec3,
  distance: number,
  azimuth: number,
  elevation: number,
): [number, number, number] {
  const c = Math.cos(elevation);
  return [
    target[0] + distance * c * Math.sin(azimuth),
    target[1] + distance * Math.sin(elevation),
    target[2] + distance * c * Math.cos(azimuth),
  ];
}
