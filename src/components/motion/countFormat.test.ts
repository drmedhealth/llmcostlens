import { describe, expect, it } from "vitest";

import { compact, usd } from "@/lib/analytics/format";

import { lockedCompact, lockedInteger, lockedUsd, tweenWidth } from "./countFormat";
import { SPRINGS } from "./presets";

describe("count-up formatting", () => {
  it("ends exactly on the house format", () => {
    for (const v of [4.64e12, 123e9, 999e3, 12.5e6, 7, 0])
      expect(lockedCompact(v)(v)).toBe(compact(v));
    for (const v of [12345, 4.2e6]) expect(lockedUsd(v)(v)).toBe(usd(v));
  });

  it("keeps the target's unit and decimals for every frame (no unit jumps, no width jitter)", () => {
    const f = lockedCompact(4.64e12);
    const frames = [0, 1e6, 999e9, 2.5e12, 4.64e12].map(f);
    expect(frames).toEqual(["0.00T", "0.00T", "1.00T", "2.50T", "4.64T"]);
    expect(new Set(frames.map((s) => s.length)).size).toBe(1);
  });

  it("sizes the box for the widest frame", () => {
    const f = lockedCompact(123e9);
    expect(tweenWidth(123e9, f)).toBe("123B".length);
    expect(lockedInteger(1234.4)).toBe("1,234");
  });

  it("exports consistent spring presets", () => {
    expect(SPRINGS.snappy.stiffness).toBeGreaterThan(SPRINGS.gentle.stiffness);
    expect(Object.values(SPRINGS).every((s) => s.type === "spring")).toBe(true);
  });
});
