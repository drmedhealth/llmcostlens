import { describe, expect, it } from "vitest";

import {
  doublingDays,
  fitLogLinear,
  forecastLogLinear,
  hhi,
  hhiBand,
  median,
  movingAverage,
  normalQuantile,
  pctChange,
  periodChange,
  rankDelta,
  rankOf,
  tQuantile,
  weeklyGrowth,
} from "./stats";

describe("basic statistics", () => {
  it("median and moving average", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(movingAverage([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
  });

  it("changes compare whole periods", () => {
    expect(pctChange(100, 110)).toBeCloseTo(0.1);
    expect(pctChange(0, 5)).toBeNull();
    const week = [1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2];
    expect(periodChange(week, 7)).toBeCloseTo(1);
    expect(periodChange([1, 2], 7)).toBeNull();
  });

  it("ranks with ties and reports deltas", () => {
    const ranks = rankOf(
      new Map([
        ["a", 10],
        ["b", 30],
        ["c", 30],
        ["d", 0],
      ]),
    );
    expect(ranks.get("b")).toBe(1);
    expect(ranks.get("c")).toBe(1);
    expect(ranks.get("a")).toBe(3);
    expect(ranks.has("d")).toBe(false);
    expect(rankDelta(5, 2)).toBe(3);
    expect(rankDelta(undefined, 2)).toBeNull();
  });
});

describe("HHI", () => {
  it("is 10,000 for a monopoly and 2,500 for four equal firms", () => {
    expect(hhi([5])).toBe(10_000);
    expect(hhi([1, 1, 1, 1])).toBeCloseTo(2500);
    expect(hhi([])).toBe(0);
  });

  it("uses the 2023 DOJ/FTC reading bands", () => {
    expect(hhiBand(999)).toBe("unconcentrated");
    expect(hhiBand(1000)).toBe("moderately concentrated");
    expect(hhiBand(1801)).toBe("highly concentrated");
  });
});

describe("quantiles", () => {
  it("match reference values", () => {
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 8);
    expect(tQuantile(0.9, 10)).toBeCloseTo(1.3722, 2);
    expect(tQuantile(0.9, 1000)).toBeCloseTo(1.2816, 2);
  });

  it.each([
    // Reference values from standard t tables.
    [0.9, 1, 3.0777],
    [0.9, 2, 1.8856],
    [0.9, 3, 1.6377],
    [0.9, 4, 1.5332],
    [0.975, 1, 12.7062],
    [0.975, 2, 4.3027],
    [0.975, 3, 3.1824],
    [0.975, 4, 2.7764],
    [0.1, 2, -1.8856],
    [0.025, 3, -3.1824],
  ])("is exact for small df: t(%s, %s) = %s", (p, df, t) => {
    expect(tQuantile(p, df)).toBeCloseTo(t, 4);
  });
});

describe("log-linear trend", () => {
  it("recovers an exact exponential and has a zero-width band", () => {
    const values = Array.from({ length: 28 }, (_, t) => 100 * Math.exp(0.1 * t));
    const fit = fitLogLinear(values);
    expect(fit).not.toBeNull();
    if (!fit) return;
    expect(fit.slope).toBeCloseTo(0.1, 8);
    expect(fit.r2).toBeCloseTo(1, 8);
    const f = forecastLogLinear(fit, 27, 14);
    expect(f).toHaveLength(14);
    expect(f[0]?.mean).toBeCloseTo(100 * Math.exp(2.8), 3);
    expect((f[0]?.upper ?? 0) - (f[0]?.lower ?? 0)).toBeLessThan(1e-3);
    expect(weeklyGrowth(fit.slope)).toBeCloseTo(Math.exp(0.7) - 1);
    expect(doublingDays(fit.slope)).toBeCloseTo(Math.LN2 / 0.1);
  });

  it("widens the band with noise and with the horizon", () => {
    const values = Array.from(
      { length: 28 },
      (_, t) => 100 * Math.exp(0.02 * t) * (t % 2 ? 1.2 : 0.85),
    );
    const fit = fitLogLinear(values);
    if (!fit) throw new Error("expected a fit");
    const f = forecastLogLinear(fit, 27, 14);
    const w1 = (f[0]?.upper ?? 0) / (f[0]?.lower ?? 1);
    const w14 = (f[13]?.upper ?? 0) / (f[13]?.lower ?? 1);
    expect(w1).toBeGreaterThan(1.1);
    expect(w14).toBeGreaterThan(w1);
  });

  it("needs four positive points and ignores zeros", () => {
    expect(fitLogLinear([1, 0, 2])).toBeNull();
    expect(doublingDays(-0.1)).toBeNull();
  });
});
