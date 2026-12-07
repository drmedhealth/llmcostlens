/**
 * Concrete colours for WebGL (which cannot read CSS variables), mirroring the theme tokens in
 * globals.css. `surface` is what sits behind the transparent canvas, so fog fades into it.
 */
export interface SceneColors {
  surface: string;
  ink: string;
  muted: string;
  line: string;
  grid: string;
  /** Marks "new" (lime fill in dark, the readable lime-family ink in light). */
  accent: string;
  /** Rim light: laser cyan. */
  rim: string;
}

const LIGHT: SceneColors = {
  surface: "#fbfaf7",
  ink: "#111418",
  muted: "#575c63",
  line: "#8e8a80",
  grid: "#d6d1c5",
  accent: "#4a6400",
  rim: "#0a6e94",
};

const DARK: SceneColors = {
  surface: "#12151a",
  ink: "#e8eaed",
  muted: "#9aa1ab",
  line: "#69717d",
  grid: "#22272f",
  accent: "#c6f432",
  rim: "#38d6f5",
};

export function sceneColors(dark: boolean): SceneColors {
  return dark ? DARK : LIGHT;
}

/** Shared footprint of the bar terrain, the surface and the hero (world units). */
export const FIELD = { width: 12, depth: 7, maxH: 3.2 } as const;

/** World x/z of a grid cell; rank 1 (row 0) sits at the back so short bars never hide tall ones. */
export function cellPosition(
  row: number,
  col: number,
  rows: number,
  cols: number,
  field: { width: number; depth: number } = FIELD,
): [number, number] {
  const dx = field.width / Math.max(1, cols);
  const dz = field.depth / Math.max(1, rows);
  return [-field.width / 2 + dx * (col + 0.5), -field.depth / 2 + dz * (row + 0.5)];
}

/** Bar footprint for a grid: about 60 % of a cell, so days and models read as separate. */
export function barSize(
  rows: number,
  cols: number,
  field: { width: number; depth: number } = FIELD,
): [number, number] {
  return [(field.width / Math.max(1, cols)) * 0.62, (field.depth / Math.max(1, rows)) * 0.56];
}

export type ExplorerMode = "terrain" | "surface" | "galaxy";
export const EXPLORER_MODES: readonly ExplorerMode[] = ["terrain", "surface", "galaxy"];

/** `?mode=` value to a mode (unknown or missing = terrain). */
export function parseMode(value: string | null | undefined): ExplorerMode {
  return (EXPLORER_MODES as readonly string[]).includes(value ?? "")
    ? (value as ExplorerMode)
    : "terrain";
}

export type CameraPreset = "iso" | "front" | "top" | "side";
export const CAMERA_PRESETS: readonly CameraPreset[] = ["iso", "front", "top", "side"];

/** Camera position and look-at for a preset; the galaxy scales with its extent. */
export function presetView(
  mode: ExplorerMode,
  preset: CameraPreset,
  extent = 10,
): { position: [number, number, number]; target: [number, number, number] } {
  if (mode === "galaxy") {
    const e = Math.max(4, extent);
    const at: [number, number, number] = [0, 0, 0];
    const views: Record<CameraPreset, [number, number, number]> = {
      iso: [e * 0.72, e * 0.78, e * 0.92],
      front: [0, e * 0.35, e * 1.6],
      top: [0.01, e * 2, 0.01],
      side: [e * 1.6, e * 0.35, 0],
    };
    return { position: views[preset], target: at };
  }
  const at: [number, number, number] = [0, 0.5, 0.4];
  const views: Record<CameraPreset, [number, number, number]> = {
    iso: [9.2, 10.4, 12.6],
    front: [0, 5.6, 14.5],
    top: [0.01, 17, 0.4],
    side: [15.5, 5.2, 0.4],
  };
  return { position: views[preset], target: at };
}
