import { describe, expect, it } from "vitest";

import { estimateTextWidth, placeLabels } from "./labels";

const overlaps = (a: { left: number; right: number }, b: { left: number; right: number }) =>
  a.left < b.right && b.left < a.right;

describe("placeLabels", () => {
  it("puts labels with room side by side in the first lane", () => {
    const placed = placeLabels(
      [
        { x: 10, width: 50 },
        { x: 200, width: 50 },
      ],
      { lanes: 3, bound: 500 },
    );
    expect(placed.map((p) => p.lane)).toEqual([0, 0]);
  });

  it("stacks close labels into separate lanes so none overlap", () => {
    const reqs = [
      { x: 300, width: 110 },
      { x: 310, width: 120 },
      { x: 318, width: 100 },
    ];
    const placed = placeLabels(reqs, { lanes: 3, bound: 800 });
    expect(placed.every((p) => p.lane !== null)).toBe(true);
    expect(new Set(placed.map((p) => p.lane)).size).toBeGreaterThan(1);
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        if (a && b && a.lane === b.lane) expect(overlaps(a, b)).toBe(false);
      }
  });

  it("flips to the left of the marker near the right edge", () => {
    const [p] = placeLabels([{ x: 480, width: 80 }], { lanes: 2, bound: 500 });
    expect(p?.anchor).toBe("end");
    expect(p?.right).toBeLessThanOrEqual(500);
  });

  it("returns lane null when every lane is taken (shown as a numbered marker)", () => {
    const reqs = Array.from({ length: 5 }, (_, i) => ({ x: 100 + i, width: 120 }));
    const placed = placeLabels(reqs, { lanes: 2, bound: 600 });
    expect(placed.filter((p) => p.lane === null).length).toBeGreaterThan(0);
    expect(placed.filter((p) => p.lane !== null).length).toBeGreaterThanOrEqual(2);
  });

  it("slides a label that fits on neither side inside the bounds", () => {
    const [p] = placeLabels([{ x: 50, width: 90 }], { lanes: 1, bound: 100 });
    expect(p?.left).toBeGreaterThanOrEqual(0);
    expect(p?.right).toBeLessThanOrEqual(100);
  });

  it("keeps input order in the output", () => {
    const placed = placeLabels(
      [
        { x: 400, width: 10 },
        { x: 10, width: 10 },
      ],
      { lanes: 1, bound: 500 },
    );
    expect(placed[0]?.left).toBeGreaterThan(300);
    expect(placed[1]?.left).toBeLessThan(100);
  });

  it("estimates monospace width at 0.6em", () => {
    expect(estimateTextWidth("abcdefghij", 10)).toBe(60);
  });
});
