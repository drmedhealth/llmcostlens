import { describe, expect, it } from "vitest";

import { citation, formatAsOf } from "./citation";

describe("citation", () => {
  it("uses the exact CC BY wording for real data", () => {
    expect(citation({ as_of: "2026-12-06T09:30:00Z" })).toBe(
      "Source: OpenRouter (openrouter.ai/rankings), as of 2026-12-06 09:30 UTC. Licensed under CC BY 4.0.",
    );
  });

  it("labels sample data unmistakably", () => {
    expect(citation({ as_of: "2026-12-06", sample: true })).toMatch(
      /^SAMPLE DATA: synthetic token counts, not real usage/,
    );
  });

  it("keeps unparseable dates verbatim", () => {
    expect(formatAsOf("yesterday")).toBe("yesterday");
    expect(formatAsOf("2026-12-06")).toBe("2026-12-06");
  });
});
