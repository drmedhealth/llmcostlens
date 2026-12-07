import { describe, expect, it } from "vitest";

import {
  budgetStatus,
  fillDays,
  findAnomalies,
  forecast,
  median,
  weekdayFactors,
  type DayValue,
} from "./forecast";

const series = (start: string, values: number[]): DayValue[] =>
  values.map((value, i) => ({
    date: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    value,
  }));

describe("forecast helpers", () => {
  it("fills gaps with zero and merges duplicate days", () => {
    expect(
      fillDays([
        { date: "2026-12-03", value: 2 },
        { date: "2026-12-01", value: 1 },
        { date: "2026-12-01", value: 1 },
      ]),
    ).toEqual([
      { date: "2026-12-01", value: 2 },
      { date: "2026-12-02", value: 0 },
      { date: "2026-12-03", value: 2 },
    ]);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("learns that weekends are quieter", () => {
    // 2026-11-02 is a Monday. Weekdays 10, weekends 2, for four weeks.
    const v = Array.from({ length: 28 }, (_, i) => (i % 7 >= 5 ? 2 : 10));
    const f = weekdayFactors(series("2026-11-02", v));
    expect(f[1]).toBeGreaterThan(1);
    expect(f[0]).toBeLessThan(0.6); // raw 0.25, shrunk towards 1 with 4 Sundays
  });
});

describe("forecast", () => {
  it("projects a flat series to the same daily rate", () => {
    const f = forecast(
      series(
        "2026-12-01",
        Array.from({ length: 10 }, () => 5),
      ),
    );
    expect(f?.month).toBe("2026-12");
    expect(f?.monthToDate).toBeCloseTo(50);
    expect(f?.daysLeft).toBe(21);
    expect(f?.monthEnd).toBeCloseTo(155, 0);
    expect(f?.next30).toBeCloseTo(150, 0);
    expect(f?.rough).toBe(false);
  });

  it("follows a rising trend, within the cap", () => {
    const up = forecast(
      series(
        "2026-11-01",
        Array.from({ length: 28 }, (_, i) => 10 + i),
      ),
    );
    const flat = forecast(
      series(
        "2026-11-01",
        Array.from({ length: 28 }, () => 23.5),
      ),
    );
    expect(up && flat && up.next30 > flat.next30).toBe(true);
    // Capped at +50% of the mean level over 30 days.
    expect(up?.next30).toBeLessThan(23.5 * 1.5 * 30 + 1);
    expect(up && up.next30High >= up.next30 && up.next30Low <= up.next30).toBe(true);
  });

  it("returns null for no data and flags short files as rough", () => {
    expect(forecast([])).toBeNull();
    expect(forecast(series("2026-12-01", [1, 2, 3]))?.rough).toBe(true);
  });
});

describe("anomalies and budget", () => {
  it("flags a clear spike and nothing in steady data", () => {
    const steady = Array.from({ length: 21 }, (_, i) => 10 + (i % 3));
    expect(findAnomalies(series("2026-11-01", steady))).toEqual([]);
    const spiky = [...steady];
    spiky[15] = 60;
    const found = findAnomalies(series("2026-11-01", spiky));
    expect(found.map((a) => a.date)).toEqual(["2026-11-16"]);
    expect(found[0]?.ratio).toBeGreaterThan(4);
  });

  it("reports budget state and the crossing day", () => {
    const f = forecast(
      series(
        "2026-12-01",
        Array.from({ length: 10 }, () => 5),
      ),
    );
    if (!f) throw new Error("no forecast");
    expect(budgetStatus(f, 0)).toBeNull();
    expect(budgetStatus(f, 1000)?.state).toBe("on-track");
    const tight = budgetStatus(f, 100);
    expect(tight?.state).toBe("over");
    expect(tight?.crossDate).toBe("2026-12-21");
    expect(tight?.dailyAllowance).toBeCloseTo(50 / 21);
  });
});
