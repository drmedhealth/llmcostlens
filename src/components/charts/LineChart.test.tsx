import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LineChart, logTicks } from "./LineChart";

class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= RO as unknown as typeof ResizeObserver;

const dates = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];

describe("LineChart", () => {
  it("renders null values as gaps and does not crash, even when a series is all null", () => {
    const { container, getByRole } = render(
      <LineChart
        dates={dates}
        series={[
          { key: "a", label: "A", color: "red", values: [1, 2, null, 4, null] },
          { key: "b", label: "B", color: "blue", values: [null, null, null, null, null] },
        ]}
        yFormat={(v) => String(v)}
      />,
    );
    const path = container.querySelector("path[stroke='red']");
    // A gap splits the line into separate sub-paths (two "M" moves).
    expect((path?.getAttribute("d") ?? "").match(/M/g)?.length).toBe(2);
    const plot = getByRole("slider");
    fireEvent.focus(plot);
    // The last day is null for A and B: the tooltip lists no series and shows no NaN.
    expect(container.textContent).not.toContain("NaN");
    fireEvent.keyDown(plot, { key: "ArrowLeft" });
    expect(plot.getAttribute("aria-valuenow")).toBe("3");
    expect(container.textContent).toContain("4");
  });

  it("lists annotations that cannot get a lane below the chart, numbered", () => {
    const annotations = Array.from({ length: 8 }, (_, i) => ({
      index: 2,
      label: `+ Some long model name ${i}`,
    }));
    const { getAllByRole } = render(
      <LineChart
        dates={dates}
        series={[{ key: "a", label: "A", color: "red", values: [1, 2, 3, 4, 5] }]}
        annotations={annotations}
        yFormat={(v) => String(v)}
      />,
    );
    const items = getAllByRole("listitem");
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]?.textContent).toMatch(/^1 \+ Some long model name/);
  });
});

describe("logTicks", () => {
  it("uses powers of ten across several decades", () => {
    expect(logTicks(0.8, 12_000)).toEqual([1, 10, 100, 1000, 10_000]);
  });
  it("uses a 1-2-5 sequence inside one or two decades", () => {
    expect(logTicks(8, 900)).toEqual([10, 20, 50, 100, 200, 500]);
  });
  it("returns nothing for an invalid domain", () => {
    expect(logTicks(0, 10)).toEqual([]);
  });
});
