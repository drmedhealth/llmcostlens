import { describe, expect, it } from "vitest";

import { slugifyFilename, toCsv } from "./exporting";
import {
  SERIES_DARK,
  SERIES_LIGHT,
  SLOT_COMPANIES,
  companyColor,
  companyHex,
  paletteCss,
  slotOrder,
} from "./palette";

describe("toCsv", () => {
  it("quotes, neutralises formulas and appends the citation", () => {
    const csv = toCsv(
      {
        columns: [
          { key: "name", label: "Model" },
          { key: "v", label: "Tokens", numeric: true },
        ],
        rows: [
          { name: "=HYPERLINK(1)", v: 5 },
          { name: 'Say "hi", ok', v: null },
        ],
      },
      ["Source: OpenRouter (openrouter.ai/rankings), as of x. Licensed under CC BY 4.0."],
    );
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("Model,Tokens");
    expect(lines[1]).toBe("'=HYPERLINK(1),5");
    expect(lines[2]).toBe('"Say ""hi"", ok",');
    expect(lines[3]).toMatch(/^# Source: OpenRouter/);
  });
  it("slugifies filenames", () => {
    expect(slugifyFilename("Share of tokens by company!")).toBe("share-of-tokens-by-company");
    expect(slugifyFilename("!!!")).toBe("chart");
  });
});

describe("palette", () => {
  it("has one colour per slot in both themes and a neutral other", () => {
    expect(SERIES_LIGHT).toHaveLength(SLOT_COMPANIES.length);
    expect(SERIES_DARK).toHaveLength(SLOT_COMPANIES.length);
    expect(companyColor("anthropic")).toBe("var(--series-1)");
    expect(companyColor("acme")).toBe("var(--series-other)");
    expect(companyHex("openai", true)).toBe(SERIES_DARK[1]);
    expect(slotOrder("acme")).toBe(SLOT_COMPANIES.length);
  });
  it("emits solid colours only", () => {
    const css = paletteCss();
    expect(css).not.toMatch(new RegExp(["gra", "dient"].join(""), "i"));
    expect(css).toContain(".dark{");
  });
});
