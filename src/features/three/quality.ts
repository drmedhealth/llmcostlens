import type { SceneQuality } from "@/stores/settingsStore";

/** What the Settings "3D scenes" switch controls. "off" never mounts WebGL (2D fallbacks). */
export interface QualityProfile {
  /** Device-pixel-ratio range handed to the canvas (upper bound capped at 1.75). */
  dpr: [number, number];
  antialias: boolean;
  /** Contact shadows under bars and the surface (off on low: a flat floor only). */
  shadows: boolean;
  /** Background star particles in the galaxy. */
  particles: number;
  /** Models (rows) in the terrain and surface. */
  rows: number;
  /** Rows in the hero skyline. */
  heroRows: number;
  /** Surface resolution: samples along the day axis, and subdivisions between model rows. */
  surfaceSamples: number;
  surfaceRowSubdiv: number;
  /** Galaxy size. */
  companies: number;
  planetsPerCompany: number;
}

const HIGH: QualityProfile = {
  dpr: [1, 1.75],
  antialias: true,
  shadows: true,
  particles: 1400,
  rows: 24,
  heroRows: 16,
  surfaceSamples: 120,
  surfaceRowSubdiv: 4,
  companies: 10,
  planetsPerCompany: 8,
};

const LOW: QualityProfile = {
  dpr: [1, 1.25],
  antialias: false,
  shadows: false,
  particles: 350,
  rows: 12,
  heroRows: 8,
  surfaceSamples: 60,
  surfaceRowSubdiv: 2,
  companies: 7,
  planetsPerCompany: 4,
};

export const MAX_DPR = 1.75;

export function qualityProfile(quality: SceneQuality): QualityProfile {
  return quality === "high" ? HIGH : LOW;
}
