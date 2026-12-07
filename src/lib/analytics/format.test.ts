import { describe, expect, it } from "vitest";

import { easternTime, utcDayEasternStart, utcDayInEastern } from "./format";

describe("Eastern-time labels for OpenRouter's UTC days", () => {
  it("spans 7 PM to 7 PM EST in winter and 8 PM to 8 PM EDT in summer", () => {
    expect(utcDayInEastern("2026-12-06")).toBe("5 Dec 7 PM – 6 Dec 7 PM EST");
    expect(utcDayInEastern("2026-07-01")).toBe("30 Jun 8 PM – 1 Jul 8 PM EDT");
    expect(utcDayInEastern(null)).toBe("–");
    expect(utcDayInEastern("bad")).toBe("–");
  });

  it("gives the short start and timestamps in Eastern time", () => {
    expect(utcDayEasternStart("2026-12-06")).toBe("from 5 Dec, 7 PM EST");
    expect(easternTime("2026-12-07T12:02:00Z")).toBe("7 Dec, 7:02 AM EST");
    expect(easternTime("nope")).toBe("–");
  });
});
