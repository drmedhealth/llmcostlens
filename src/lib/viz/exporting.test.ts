import { describe, expect, it } from "vitest";

import { citation } from "@/lib/data/citation";
import { vercelCitation } from "@/lib/data/vercel";

import { EXPORT_CITE, citationFooter, serializeSvg, wrapLines } from "./exporting";

const OPENROUTER = citation({ as_of: "2026-12-05T03:17:00Z", sample: false });
const VERCEL = vercelCitation({ start_date: "2026-01-01", end_date: "2026-12-05" } as never);

describe("wrapLines", () => {
  it("never exceeds the line limit and keeps every word in order", () => {
    const text =
      "Source: OpenRouter (openrouter.ai/rankings), as of 5 Dec 2026. Licensed CC BY 4.0.";
    const lines = wrapLines([text], 30);
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(30);
    expect(lines.join(" ")).toBe(text);
  });
  it("starts each paragraph on its own line", () => {
    expect(wrapLines(["one two", "three"], 40)).toEqual(["one two", "three"]);
  });
  it("hard-splits a word longer than a line (long URLs)", () => {
    const lines = wrapLines(["x".repeat(25)], 10);
    expect(lines).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
  });
  it("collapses whitespace and drops empty paragraphs", () => {
    expect(wrapLines(["  a \n b  ", ""], 20)).toEqual(["a b"]);
  });
});

describe("citationFooter", () => {
  it("fits both the OpenRouter and the Vercel notice on a phone-width chart", () => {
    const width = 350;
    const { lines, height } = citationFooter([OPENROUTER, VERCEL], width);
    const maxChars = Math.floor((width - EXPORT_CITE.padX * 2) / EXPORT_CITE.charWidth);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(maxChars);
    expect(lines.join(" ")).toContain("CC BY 4.0");
    expect(lines.join(" ")).toContain("Vercel AI Gateway");
    expect(height).toBe(
      EXPORT_CITE.padTop + lines.length * EXPORT_CITE.lineHeight + EXPORT_CITE.padBottom,
    );
  });
  it("grows with the number of lines", () => {
    expect(citationFooter([OPENROUTER, VERCEL], 320).height).toBeGreaterThan(
      citationFooter([OPENROUTER, VERCEL], 1200).height,
    );
  });
});

describe("serializeSvg", () => {
  it("writes every citation as wrapped tspans inside a taller canvas", () => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "360");
    svg.setAttribute("height", "200");
    document.body.appendChild(svg);
    const out = serializeSvg(svg, [OPENROUTER, VERCEL], "rgb(255,255,255)", "rgb(80,85,92)");
    svg.remove();
    const doc = new DOMParser().parseFromString(out.svg, "image/svg+xml");
    const spans = Array.from(doc.querySelectorAll("tspan")).map((t) => t.textContent ?? "");
    expect(spans.length).toBeGreaterThan(3);
    expect(spans.join(" ")).toBe(
      wrapLines([OPENROUTER, VERCEL], (360 - 2 * EXPORT_CITE.padX) / EXPORT_CITE.charWidth).join(
        " ",
      ),
    );
    expect(out.width).toBe(360);
    expect(out.height).toBe(200 + citationFooter([OPENROUTER, VERCEL], 360).height);
    expect(doc.documentElement.getAttribute("height")).toBe(String(out.height));
    const lastY = Number(doc.querySelectorAll("tspan")[spans.length - 1]?.getAttribute("y"));
    expect(lastY).toBeLessThan(out.height);
  });
});
