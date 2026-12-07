import { describe, expect, it } from "vitest";

import { lastDays } from "@/lib/analytics/series";
import type { Insight } from "@/lib/analytics/insights";
import { SEQUENTIAL } from "@/lib/viz/palette";
import { dataset } from "@/test/fixtures";

import {
  GALAXY,
  angularSpeed,
  flattenPlanets,
  galaxyExtent,
  galaxyInputs,
  hashAngle,
  layoutGalaxy,
  planetPosition,
  planetsByTokens,
  weekGrowth,
  type GalaxyModelInput,
} from "./galaxy";
import {
  datasetLogDomain,
  heightToValue,
  logDomain,
  logHeight,
  logHeights,
  logTicks,
} from "./grid";
import {
  INTRO,
  damp,
  dollyPosition,
  easeInOutCubic,
  easeOutCubic,
  orbitPosition,
  riseDelay,
  rippleAt,
  springSettled,
  springStep,
} from "./motionMath";
import { MAX_DPR, qualityProfile } from "./quality";
import { FIELD, barSize, cellPosition, parseMode, presetView } from "./sceneTheme";
import {
  catmullRom,
  cellAt,
  gridGeometry,
  heightField,
  lerpToward,
  rampColor,
  resample,
  surfaceRamp,
} from "./surface";
import { buildTour, tourCaption } from "./tour";

describe("motion maths", () => {
  it("eases from 0 to 1 and clamps outside the range", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it("damps the same amount per second at any frame rate", () => {
    let a = 0;
    for (let i = 0; i < 30; i++) a += (1 - a) * damp(3, 1 / 30);
    let b = 0;
    for (let i = 0; i < 144; i++) b += (1 - b) * damp(3, 1 / 144);
    expect(a).toBeCloseTo(b, 6);
    expect(damp(3, -1)).toBe(0);
  });

  it("springs settle on the target, overshooting a little when under-damped", () => {
    let s = { x: 0, v: 0 };
    let peak = 0;
    for (let i = 0; i < 600; i++) {
      s = springStep(s, 1, 1 / 60, 120, 14);
      peak = Math.max(peak, s.x);
    }
    expect(springSettled(s, 1)).toBe(true);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.15);
  });

  it("stays stable across a long dropped frame", () => {
    const s = springStep({ x: 0, v: 0 }, 1, 0.5, 120, 14);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Math.abs(s.x)).toBeLessThan(2);
  });

  it("raises days oldest to newest and fits long windows in the intro", () => {
    expect(riseDelay(0, 30)).toBe(INTRO.firstRise);
    expect(riseDelay(10, 30)).toBeGreaterThan(riseDelay(9, 30));
    expect(riseDelay(89, 90)).toBeLessThanOrEqual(INTRO.firstRise + 1.6 + 1e-9);
    expect(riseDelay(0, 1)).toBe(INTRO.firstRise);
  });

  it("ripples only the newest days, only for its duration", () => {
    expect(rippleAt(-0.1, 0, 29, 16, 30)).toBe(0);
    expect(rippleAt(5, 0, 29, 16, 30)).toBe(0);
    expect(rippleAt(0.5, 0, 10, 16, 30)).toBe(0);
    const hits = Array.from({ length: 16 }, (_, r) => rippleAt(0.6, r, 29, 16, 30));
    expect(hits.some((v) => v !== 0)).toBe(true);
    expect(Math.max(...hits.map(Math.abs))).toBeLessThanOrEqual(0.22);
  });

  it("dollies from start to rest and orbits at the given distance", () => {
    expect(dollyPosition(0, [10, 10, 10], [1, 2, 3])).toEqual([10, 10, 10]);
    expect(dollyPosition(99, [10, 10, 10], [1, 2, 3])).toEqual([1, 2, 3]);
    const p = orbitPosition([1, 0, 0], 5, 0.3, 0.4);
    expect(Math.hypot(p[0] - 1, p[1], p[2])).toBeCloseTo(5);
  });
});

describe("quality profile", () => {
  it("caps dpr at 1.75 and scales shadows, particles and mesh sizes down on low", () => {
    const high = qualityProfile("high");
    const low = qualityProfile("low");
    expect(high.dpr[1]).toBe(MAX_DPR);
    expect(low.dpr[1]).toBeLessThan(MAX_DPR);
    expect(high.shadows).toBe(true);
    expect(low.shadows).toBe(false);
    expect(low.particles).toBeLessThan(high.particles);
    expect(low.rows).toBeLessThan(high.rows);
    expect(low.surfaceSamples).toBeLessThan(high.surfaceSamples);
    expect(qualityProfile("off")).toEqual(low);
  });
});

describe("log heights", () => {
  it("uses one domain so the same value has the same height in any window", () => {
    const d = { lo: 3, hi: 9 };
    expect(logHeight(0, d)).toBe(0);
    expect(logHeight(1e3, d)).toBeCloseTo(0.06);
    expect(logHeight(1e9, d)).toBeCloseTo(1);
    expect(heightToValue(logHeight(1e6, d), d)).toBeCloseTo(1e6, -1);
    expect(logHeights([[1e3, 1e9]], d)).toEqual([[logHeight(1e3, d), logHeight(1e9, d)]]);
    expect(logDomain([[0, 0]])).toBeNull();
    expect(logHeights([[0, 5]])[0]?.[1]).toBeCloseTo(0.06);
  });

  it("ticks whole decades inside the domain", () => {
    const ticks = logTicks({ lo: 2.5, hi: 9.2 }, 4);
    expect(ticks.every((t) => Number.isInteger(Math.log10(t.value)))).toBe(true);
    expect(ticks.length).toBeLessThanOrEqual(4);
    expect(ticks[0]?.value).toBe(1e3);
  });

  it("builds the dataset domain from named models only", () => {
    const d = datasetLogDomain(dataset());
    expect(d).not.toBeNull();
    expect(d?.hi).toBeGreaterThan(d?.lo ?? Infinity);
  });
});

describe("surface vertex generation", () => {
  it("passes Catmull-Rom through its control points", () => {
    expect(catmullRom(0, 1, 2, 3, 0)).toBe(1);
    expect(catmullRom(0, 1, 2, 3, 1)).toBe(2);
    expect(catmullRom(0, 1, 2, 3, 0.5)).toBeCloseTo(1.5);
  });

  it("resamples with exact ends and clamps overshoot to 0..1", () => {
    const r = resample([0, 1, 0, 1], 10);
    expect(r).toHaveLength(10);
    expect(r[0]).toBe(0);
    expect(r[9]).toBe(1);
    expect(r.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(resample([], 3)).toEqual([0, 0, 0]);
    expect(resample([0.4], 3)).toEqual([0.4, 0.4, 0.4]);
  });

  it("keeps the day axis at a fixed vertex count so any two windows morph", () => {
    const a = heightField([[0.1, 0.2, 0.3]], 40, 3);
    const b = heightField(
      [
        [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
        [0.2, 0.2, 0.2, 0.2, 0.2, 0.2],
        [0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
      ],
      40,
      3,
    );
    expect(a.nx).toBe(40);
    expect(b.nx).toBe(40);
    expect(b.nz).toBe(7);
    expect(b.h).toHaveLength(40 * 7);
    // Model rows land exactly on every `subdiv`-th vertex row.
    expect(b.h[0]).toBeCloseTo(0.5);
    expect(b.h[3 * 40]).toBeCloseTo(0.2);
    expect(b.h[6 * 40 + 39]).toBeCloseTo(0.9);
  });

  it("builds an indexed grid with upward-facing triangles", () => {
    const g = gridGeometry(3, 2, 2, 1);
    expect(g.positions).toHaveLength(3 * 2 * 3);
    expect(g.indices).toHaveLength(2 * 1 * 6);
    expect(Math.max(...g.indices)).toBe(5);
    expect(g.positions[0]).toBe(-1);
    expect(g.positions[2]).toBe(-0.5);
    // First triangle a(0,0) c(0,1) b(1,0): (c-a) x (b-a) has +y.
    const [ia, ic, ib] = [g.indices[0] ?? 0, g.indices[1] ?? 0, g.indices[2] ?? 0];
    const p = (i: number) => [g.positions[i * 3] ?? 0, 0, g.positions[i * 3 + 2] ?? 0];
    const [a, b, c] = [p(ia), p(ib), p(ic)];
    const u = [(c[0] ?? 0) - (a[0] ?? 0), (c[2] ?? 0) - (a[2] ?? 0)];
    const v = [(b[0] ?? 0) - (a[0] ?? 0), (b[2] ?? 0) - (a[2] ?? 0)];
    const ny = (u[1] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[1] ?? 0);
    expect(ny).toBeGreaterThan(0);
  });

  it("lerps vertex heights toward the target and reports the gap", () => {
    const cur = new Float32Array([0, 1]);
    const gap = lerpToward(cur, new Float32Array([1, 1]), 0.5);
    expect(cur[0]).toBeCloseTo(0.5);
    expect(gap).toBeCloseTo(0.5);
    expect(lerpToward(cur, new Float32Array([0.5, 1]), 1)).toBe(0);
  });

  it("maps surface uv back to the grid cell", () => {
    expect(cellAt(0, 0, 5, 30)).toEqual({ row: 0, col: 0 });
    expect(cellAt(1, 1, 5, 30)).toEqual({ row: 4, col: 29 });
    expect(cellAt(0.5, 0.5, 5, 31)).toEqual({ row: 2, col: 15 });
  });

  it("colours from a one-hue ramp, flipped in dark mode", () => {
    expect(rampColor(["#000000", "#ffffff"], 0.5)).toEqual([0.5, 0.5, 0.5]);
    expect(surfaceRamp(false)[0]).toBe(SEQUENTIAL[0]);
    expect(surfaceRamp(true)[0]).toBe(SEQUENTIAL[SEQUENTIAL.length - 1]);
  });
});

const input = (over: Partial<GalaxyModelInput>): GalaxyModelInput => ({
  key: "a/m",
  label: "M",
  companyId: "a",
  company: "A",
  tokens: 100,
  last7: 10,
  prev7: 10,
  isNew: false,
  ...over,
});

describe("galaxy orbit layout", () => {
  it("speed is proportional to 7-day growth with direction, clamped", () => {
    expect(weekGrowth(15, 10)).toBeCloseTo(0.5);
    expect(weekGrowth(5, 0)).toBeNull();
    expect(angularSpeed(0, false)).toBe(0);
    expect(angularSpeed(0.5, false)).toBeCloseTo(GALAXY.omegaMax / 2);
    expect(angularSpeed(-0.25, false)).toBeCloseTo(-GALAXY.omegaMax / 4);
    expect(angularSpeed(9, false)).toBe(GALAXY.omegaMax);
    expect(angularSpeed(null, true)).toBe(GALAXY.omegaMax);
    expect(angularSpeed(null, false)).toBe(0);
  });

  it("sizes planets by √tokens and orbits by rank in the company", () => {
    const stars = layoutGalaxy(
      [
        input({ key: "a/1", tokens: 400 }),
        input({ key: "a/2", tokens: 100 }),
        input({ key: "a/3", tokens: 25 }),
      ],
      { companies: 5, planetsPerCompany: 8 },
    );
    const ps = stars[0]?.planets ?? [];
    expect(ps.map((p) => p.rank)).toEqual([1, 2, 3]);
    expect((ps[0]?.radius ?? 0) / (ps[1]?.radius ?? 1)).toBeCloseTo(2);
    expect((ps[1]?.radius ?? 0) / (ps[2]?.radius ?? 1)).toBeCloseTo(2);
    expect(ps[1]?.orbitRadius).toBeCloseTo((ps[0]?.orbitRadius ?? 0) + GALAXY.orbitStep);
  });

  it("keeps a minimum planet size and caps companies and planets", () => {
    const models = Array.from({ length: 12 }, (_, i) =>
      input({
        key: `c${i % 6}/m${i}`,
        companyId: `c${i % 6}`,
        company: `C${i % 6}`,
        tokens: 1e6 / (i + 1) ** 3,
      }),
    );
    const stars = layoutGalaxy(models, { companies: 4, planetsPerCompany: 1 });
    expect(stars).toHaveLength(4);
    expect(stars.every((s) => s.planets.length === 1)).toBe(true);
    expect(flattenPlanets(stars).every((p) => p.planet.radius >= GALAXY.planetMin)).toBe(true);
    expect(stars[0]?.position).toEqual([0, 0, 0]);
  });

  it("places systems without overlap", () => {
    const models = Array.from({ length: 40 }, (_, i) =>
      input({
        key: `c${i % 10}/m${i}`,
        companyId: `c${i % 10}`,
        company: `C${i % 10}`,
        tokens: 1000 - i,
      }),
    );
    const stars = layoutGalaxy(models, { companies: 10, planetsPerCompany: 8 });
    for (let i = 0; i < stars.length; i++)
      for (let j = i + 1; j < stars.length; j++) {
        const a = stars[i];
        const b = stars[j];
        if (!a || !b) continue;
        const d = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
        expect(d).toBeGreaterThanOrEqual(a.extent + b.extent);
      }
    expect(galaxyExtent(stars)).toBeGreaterThan(stars[0]?.extent ?? 0);
  });

  it("moves planets on their orbit, counter-clockwise for growth", () => {
    const [star] = layoutGalaxy([input({ last7: 20, prev7: 10 })], {
      companies: 1,
      planetsPerCompany: 1,
    });
    const planet = star?.planets[0];
    if (!star || !planet) throw new Error("no planet");
    const p0 = planetPosition(star, planet, 0);
    const p1 = planetPosition(star, planet, 1);
    expect(Math.hypot(p0[0], p0[2])).toBeCloseTo(planet.orbitRadius);
    expect(Math.hypot(p1[0], p1[2])).toBeCloseTo(planet.orbitRadius);
    // Angle (seen from +y, with -z up the screen) increases with time.
    const ang = (p: number[]) => Math.atan2(-(p[2] ?? 0), p[0] ?? 0);
    const delta = (ang(p1) - ang(p0) + Math.PI * 2) % (Math.PI * 2);
    expect(delta).toBeCloseTo(planet.angularSpeed);
  });

  it("hashes model keys to a stable angle", () => {
    expect(hashAngle("x")).toBe(hashAngle("x"));
    expect(hashAngle("x")).not.toBe(hashAngle("y"));
    expect(hashAngle("anything")).toBeLessThan(Math.PI * 2);
  });

  it("derives inputs from the dataset: growth, and new models relative to the window end", () => {
    const ds = dataset();
    const inputs = galaxyInputs(ds, lastDays(ds, 30));
    const google = inputs.find((m) => m.companyId === "google");
    const anthropic = inputs.find((m) => m.companyId === "anthropic");
    expect(google?.isNew).toBe(true);
    expect(anthropic?.isNew).toBe(false);
    expect(weekGrowth(anthropic?.last7 ?? 0, anthropic?.prev7 ?? 0)).toBeCloseTo(
      Math.exp(0.05 * 7) - 1,
      3,
    );
    expect(inputs.some((m) => m.companyId === "other")).toBe(false);
    const stars = layoutGalaxy(inputs, { companies: 10, planetsPerCompany: 8 });
    expect(planetsByTokens(stars)[0]?.planet.companyId).toBe("anthropic");
  });
});

const insight = (over: Partial<Insight> & Pick<Insight, "id" | "kind">): Insight => ({
  title: over.id,
  detail: "detail",
  ...over,
});

describe("tour sequence", () => {
  const items: Insight[] = [
    insight({ id: "leader-model", kind: "leader", modelKey: "lead" }),
    insight({ id: "leader-company", kind: "company" }),
    insight({ id: "up-a", kind: "mover-up", modelKey: "a" }),
    insight({ id: "up-b", kind: "mover-up", modelKey: "b" }),
    insight({ id: "down-c", kind: "mover-down", modelKey: "c" }),
    insight({ id: "new-d", kind: "entrant", modelKey: "d" }),
    insight({ id: "new-a", kind: "entrant", modelKey: "a" }),
  ];

  it("visits movers then entrants in insight order, only models in view, no repeats", () => {
    const stops = buildTour(items, new Set(["a", "c", "d", "lead"]));
    expect(stops.map((s) => s.modelKey)).toEqual(["a", "c", "d"]);
    expect(stops.map((s) => s.kind)).toEqual(["mover-up", "mover-down", "entrant"]);
  });

  it("caps the number of stops", () => {
    expect(buildTour(items, new Set(["a", "b", "c", "d"]), 2)).toHaveLength(2);
  });

  it("falls back to the leader, and to nothing when nothing is in view", () => {
    expect(buildTour(items, new Set(["lead"])).map((s) => s.kind)).toEqual(["leader"]);
    expect(buildTour(items, new Set())).toEqual([]);
  });

  it("captions with position, title and detail", () => {
    const [stop] = buildTour(items, new Set(["a"]));
    if (!stop) throw new Error("no stop");
    expect(tourCaption(stop, 0, 3)).toBe("1 of 3. up-a. detail");
  });
});

describe("scene layout", () => {
  it("parses ?mode= with terrain as the default", () => {
    expect(parseMode("galaxy")).toBe("galaxy");
    expect(parseMode("surface")).toBe("surface");
    expect(parseMode("nope")).toBe("terrain");
    expect(parseMode(null)).toBe("terrain");
  });

  it("puts rank 1 at the back and cells inside the field", () => {
    const [x0, z0] = cellPosition(0, 0, 4, 10);
    const [x1, z1] = cellPosition(3, 9, 4, 10);
    expect(z0).toBeLessThan(z1);
    expect(x0).toBeGreaterThan(-FIELD.width / 2);
    expect(x1).toBeLessThan(FIELD.width / 2);
    const [bw, bd] = barSize(4, 10);
    expect(bw).toBeLessThan(FIELD.width / 10);
    expect(bd).toBeLessThan(FIELD.depth / 4);
  });

  it("frames the galaxy by its extent", () => {
    const near = presetView("galaxy", "iso", 5).position;
    const far = presetView("galaxy", "iso", 20).position;
    expect(Math.hypot(...far)).toBeGreaterThan(Math.hypot(...near));
    expect(presetView("terrain", "top", 5).position[1]).toBeGreaterThan(10);
  });
});
