import { SEQUENTIAL } from "@/lib/viz/palette";

/**
 * Height-field maths for the /terrain "surface" mode: a smooth mesh of log tokens over
 * day (x) x model rank (z). Pure and three-free; the scene copies these arrays into buffers.
 */

/** Uniform Catmull-Rom between p1 and p2. */
export function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Resamples a series to `samples` points with Catmull-Rom (end points repeated), clamped to
 * [0, 1] so overshoot never shows a negative or above-axis height. Endpoints are exact.
 */
export function resample(values: readonly number[], samples: number): number[] {
  const n = values.length;
  if (samples <= 0) return [];
  if (n === 0) return new Array<number>(samples).fill(0);
  if (n === 1 || samples === 1) return new Array<number>(samples).fill(values[0] ?? 0);
  const at = (i: number) => values[Math.min(n - 1, Math.max(0, i))] ?? 0;
  const out: number[] = [];
  for (let s = 0; s < samples; s++) {
    const x = (s / (samples - 1)) * (n - 1);
    const i = Math.min(n - 2, Math.floor(x));
    const t = x - i;
    const v = catmullRom(at(i - 1), at(i), at(i + 1), at(i + 2), t);
    out.push(Math.min(1, Math.max(0, v)));
  }
  return out;
}

export interface HeightField {
  /** Vertices along x (days) and z (model rows). */
  nx: number;
  nz: number;
  /** Row-major heights, h[z * nx + x], in 0..1. */
  h: Float32Array;
}

/**
 * Smooth height field from a rows x days grid of 0..1 heights: each row is resampled to `samples`
 * columns, then `subdiv` vertices are interpolated between neighbouring rows. The day axis always
 * has the same vertex count, so windows of different length can morph into each other.
 */
export function heightField(
  heights: readonly (readonly number[])[],
  samples: number,
  subdiv: number,
): HeightField {
  const rows = heights.length;
  const nx = Math.max(2, samples);
  const along = heights.map((row) => resample(row, nx));
  const sub = Math.max(1, Math.round(subdiv));
  const nz = rows <= 1 ? 2 : (rows - 1) * sub + 1;
  const h = new Float32Array(nx * nz);
  if (rows === 0) return { nx, nz, h };
  for (let x = 0; x < nx; x++) {
    const column = along.map((row) => row[x] ?? 0);
    const zs = rows === 1 ? [column[0] ?? 0, column[0] ?? 0] : resample(column, nz);
    for (let z = 0; z < nz; z++) h[z * nx + x] = zs[z] ?? 0;
  }
  return { nx, nz, h };
}

export interface GridGeometry {
  /** xyz per vertex; y is 0 (heights are written by the scene). */
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/** A flat nx x nz grid centred on the origin, `width` along x and `depth` along z. */
export function gridGeometry(nx: number, nz: number, width: number, depth: number): GridGeometry {
  const positions = new Float32Array(nx * nz * 3);
  const uvs = new Float32Array(nx * nz * 2);
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const i = z * nx + x;
      const u = nx > 1 ? x / (nx - 1) : 0;
      const v = nz > 1 ? z / (nz - 1) : 0;
      positions[i * 3] = (u - 0.5) * width;
      positions[i * 3 + 2] = (v - 0.5) * depth;
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
  const quads = Math.max(0, nx - 1) * Math.max(0, nz - 1);
  const indices = new Uint32Array(quads * 6);
  let k = 0;
  for (let z = 0; z < nz - 1; z++)
    for (let x = 0; x < nx - 1; x++) {
      const a = z * nx + x;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      // Counter-clockwise seen from above (+y), so normals point up.
      indices.set([a, c, b, b, c, d], k);
      k += 6;
    }
  return { positions, uvs, indices };
}

/** out[i] += (to[i] - out[i]) * t; returns the largest remaining gap. */
export function lerpToward(out: Float32Array, to: Float32Array, t: number): number {
  let gap = 0;
  const n = Math.min(out.length, to.length);
  for (let i = 0; i < n; i++) {
    const cur = out[i] ?? 0;
    const next = cur + ((to[i] ?? 0) - cur) * t;
    out[i] = next;
    gap = Math.max(gap, Math.abs((to[i] ?? 0) - next));
  }
  return gap;
}

/** The grid cell under a surface uv (u along days, v along model rows). */
export function cellAt(
  u: number,
  v: number,
  rows: number,
  cols: number,
): { row: number; col: number } {
  const clampI = (x: number, n: number) => Math.min(n - 1, Math.max(0, x));
  return {
    row: clampI(Math.round(v * (rows - 1)), rows),
    col: clampI(Math.round(u * (cols - 1)), cols),
  };
}

function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Piecewise-linear colour ramp over hex stops (parsed once). Returns a lookup t (0..1) -> rgb
 * in 0..1 that writes into `out` to stay allocation-free in the frame loop.
 */
export function rampLookup(stops: readonly string[]) {
  const rgb = stops.length > 0 ? stops.map(hexRgb) : [hexRgb("#808080")];
  const last = rgb.length - 1;
  return (t: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] => {
    const x = Math.min(1, Math.max(0, t)) * last;
    const i = Math.min(Math.max(0, last - 1), Math.floor(x));
    const a = rgb[i] ?? rgb[0] ?? [0.5, 0.5, 0.5];
    const b = rgb[Math.min(last, i + 1)] ?? a;
    const f = last === 0 ? 0 : x - i;
    out[0] = a[0] + (b[0] - a[0]) * f;
    out[1] = a[1] + (b[1] - a[1]) * f;
    out[2] = a[2] + (b[2] - a[2]) * f;
    return out;
  };
}

/** One-off ramp lookup (tests, legends). */
export function rampColor(stops: readonly string[], t: number): [number, number, number] {
  return rampLookup(stops)(t);
}

/** Ramp for the surface: one hue, light -> dark on light; flipped on dark (low recedes). */
export function surfaceRamp(dark: boolean): readonly string[] {
  return dark ? [...SEQUENTIAL].reverse() : SEQUENTIAL;
}
