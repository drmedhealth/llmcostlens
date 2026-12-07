/**
 * "Galaxy" layout for /terrain: each company is a star, its models orbit it.
 *
 *   planet radius  ∝ √(tokens in the window)          (area ∝ tokens)
 *   orbit radius   = the model's rank inside its company (1 = innermost)
 *   angular speed  ∝ 7-day growth, clamped to ±100 %; negative growth orbits clockwise
 *   ring           = new model (first traffic in the last 14 days of the window)
 *
 * Pure and three-free (unit-tested); the scene only turns it into meshes.
 */
import { groupSeries, rankGroups, type DayWindow } from "@/lib/analytics/series";
import type { Dataset } from "@/lib/data/normalize";

export interface GalaxyModelInput {
  key: string;
  label: string;
  companyId: string;
  company: string;
  /** Tokens in the window. */
  tokens: number;
  /** Tokens in the last 7 days of the window and the 7 days before. */
  last7: number;
  prev7: number;
  isNew: boolean;
}

export interface Planet extends GalaxyModelInput {
  /** 1-based rank inside the company. */
  rank: number;
  /** last7 / prev7 - 1, or null when there was no traffic the week before. */
  growth: number | null;
  radius: number;
  orbitRadius: number;
  /** Radians per second (positive = counter-clockwise seen from above). */
  angularSpeed: number;
  /** Starting angle (stable per model key). */
  phase: number;
}

export interface Star {
  companyId: string;
  company: string;
  tokens: number;
  radius: number;
  position: [number, number, number];
  /** Outer radius of the system (last orbit plus its planet). */
  extent: number;
  planets: Planet[];
}

export const GALAXY = {
  planetMax: 0.42,
  planetMin: 0.05,
  starMin: 0.28,
  starMax: 0.62,
  firstGap: 0.75,
  orbitStep: 0.92,
  /** Angular speed at ±100 % week-over-week growth (rad/s). */
  omegaMax: 0.9,
  margin: 0.9,
  newDays: 14,
} as const;

const NEW_DAYS = GALAXY.newDays;

/** Stable 0..2π angle from a string (FNV-1a). */
export function hashAngle(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967296) * Math.PI * 2;
}

export function weekGrowth(last7: number, prev7: number): number | null {
  return prev7 > 0 ? last7 / prev7 - 1 : null;
}

/** Signed angular speed: proportional to growth, clamped; a brand-new model spins at the max. */
export function angularSpeed(growth: number | null, isNew: boolean): number {
  if (growth === null) return isNew ? GALAXY.omegaMax : 0;
  return GALAXY.omegaMax * Math.max(-1, Math.min(1, growth));
}

/** Per-model inputs over a window (the `other` bucket excluded). */
export function galaxyInputs(ds: Dataset, w: DayWindow): GalaxyModelInput[] {
  const sumRange = (v: readonly number[], a: number, b: number) => {
    let s = 0;
    for (let i = Math.max(0, a); i <= b; i++) s += v[i] ?? 0;
    return s;
  };
  const history = w.end + 1;
  return rankGroups(groupSeries(ds, "model"), w)
    .filter((g) => !g.members[0]?.isOther && g.total > 0)
    .map((g) => {
      const first = g.values.findIndex((v) => v > 0);
      return {
        key: g.key,
        label: g.label,
        companyId: g.companyId,
        company: g.company,
        tokens: g.total,
        last7: sumRange(g.values, w.end - 6, w.end),
        prev7: sumRange(g.values, w.end - 13, w.end - 7),
        // Same rule as lifecycle.newEntrants, but relative to the window end.
        isNew: history > NEW_DAYS * 2 && first >= history - NEW_DAYS,
      };
    });
}

/**
 * Lays out the galaxy. Companies are ranked by tokens; the biggest sits at the centre and the
 * rest are placed on a golden-angle spiral, pushed outward until no two systems overlap.
 */
export function layoutGalaxy(
  models: readonly GalaxyModelInput[],
  opts: { companies: number; planetsPerCompany: number },
): Star[] {
  const byCompany = new Map<string, GalaxyModelInput[]>();
  for (const m of models) {
    const list = byCompany.get(m.companyId) ?? [];
    list.push(m);
    byCompany.set(m.companyId, list);
  }
  const companies = [...byCompany.entries()]
    .map(([companyId, list]) => ({
      companyId,
      company: list[0]?.company ?? companyId,
      tokens: list.reduce((s, m) => s + m.tokens, 0),
      list: [...list].sort((a, b) => b.tokens - a.tokens).slice(0, opts.planetsPerCompany),
    }))
    .filter((c) => c.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, opts.companies);
  if (companies.length === 0) return [];

  const maxCompany = companies[0]?.tokens ?? 1;
  const maxModel = Math.max(...companies.flatMap((c) => c.list.map((m) => m.tokens)), 1);

  const stars: Star[] = companies.map((c) => {
    const radius =
      GALAXY.starMin + (GALAXY.starMax - GALAXY.starMin) * Math.sqrt(c.tokens / maxCompany);
    const planets: Planet[] = c.list.map((m, i) => {
      const growth = weekGrowth(m.last7, m.prev7);
      return {
        ...m,
        rank: i + 1,
        growth,
        radius: Math.max(GALAXY.planetMin, GALAXY.planetMax * Math.sqrt(m.tokens / maxModel)),
        orbitRadius: radius + GALAXY.firstGap + i * GALAXY.orbitStep,
        angularSpeed: angularSpeed(growth, m.isNew),
        phase: hashAngle(m.key),
      };
    });
    const last = planets[planets.length - 1];
    return {
      companyId: c.companyId,
      company: c.company,
      tokens: c.tokens,
      radius,
      position: [0, 0, 0],
      extent: last ? last.orbitRadius + GALAXY.planetMax : radius,
      planets,
    };
  });

  const golden = Math.PI * (3 - Math.sqrt(5));
  const placed: Star[] = [];
  stars.forEach((star, i) => {
    if (i === 0) {
      placed.push(star);
      return;
    }
    const angle = i * golden;
    let r = (placed[0]?.extent ?? 0) + star.extent + GALAXY.margin;
    const fits = (x: number, z: number) =>
      placed.every(
        (p) =>
          Math.hypot(p.position[0] - x, p.position[2] - z) >=
          p.extent + star.extent + GALAXY.margin,
      );
    let x = Math.cos(angle) * r;
    let z = Math.sin(angle) * r;
    for (let guard = 0; guard < 400 && !fits(x, z); guard++) {
      r += 0.25;
      x = Math.cos(angle) * r;
      z = Math.sin(angle) * r;
    }
    star.position = [x, 0, z];
    placed.push(star);
  });
  return placed;
}

/** World position of a planet at time `t` seconds. */
export function planetPosition(star: Star, planet: Planet, t: number): [number, number, number] {
  const a = planet.phase + planet.angularSpeed * t;
  return [
    star.position[0] + Math.cos(a) * planet.orbitRadius,
    star.position[1],
    star.position[2] - Math.sin(a) * planet.orbitRadius,
  ];
}

/** Radius of a circle containing every system (for camera framing). */
export function galaxyExtent(stars: readonly Star[]): number {
  return stars.reduce(
    (m, s) => Math.max(m, Math.hypot(s.position[0], s.position[2]) + s.extent),
    1,
  );
}

export interface PlanetRef {
  star: Star;
  planet: Planet;
}

/** Flat list of planets with their star, in render order (instance id = index). */
export function flattenPlanets(stars: readonly Star[]): PlanetRef[] {
  return stars.flatMap((star) => star.planets.map((planet) => ({ star, planet })));
}

/** Planets ordered by tokens (for keyboard stepping), largest first. */
export function planetsByTokens(stars: readonly Star[]): PlanetRef[] {
  return flattenPlanets(stars).sort((a, b) => b.planet.tokens - a.planet.tokens);
}
