/**
 * Chart colours, derived with the dataviz colour formula and checked with its validator
 * (scripts/validate_palette.js) against this app's own chart surfaces:
 *
 *   light  #FBFAF7: lightness band, chroma floor, adjacent CVD (worst ΔE 13.9) and the
 *          normal-vision floor (worst ΔE 30.1) PASS; orange and olive sit just under 3:1, so
 *          every chart ships direct labels or its table view (relief rule).
 *   dark   #12151A: all checks PASS (worst adjacent CVD ΔE 10.1, all >= 3:1).
 *
 * Slot ORDER is the CVD-safety mechanism and never changes. Colour follows the company, never
 * its rank: a company keeps its slot when filters change. Companies without a slot fold into
 * "Other" (neutral). Scatter plots (all-pairs) colour one highlighted company only.
 */
export const SLOT_COMPANIES = [
  "anthropic",
  "openai",
  "google",
  "x-ai",
  "deepseek",
  "qwen",
  "z-ai",
] as const;

export const SERIES_LIGHT = [
  "#0a84b8",
  "#f26b1d",
  "#6a4ce2",
  "#8a9e00",
  "#e0569a",
  "#008a17",
  "#2f6fe0",
] as const;
export const SERIES_DARK = [
  "#1aa3d9",
  "#e8692a",
  "#9887ef",
  "#8ea200",
  "#e24d8b",
  "#0aac23",
  "#4c86ee",
] as const;
export const OTHER_LIGHT = "#9a978f";
export const OTHER_DARK = "#5d636d";

/** Sequential one-hue ramp (blue, from the reference palette) for heatmaps, light -> dark. */
export const SEQUENTIAL = [
  "#cce3fd",
  "#9dc8f7",
  "#6aabf1",
  "#338ced",
  "#2370cd",
  "#1757ac",
  "#0e3d7e",
] as const;

export function slotOf(companyId: string): number | null {
  const index = (SLOT_COMPANIES as readonly string[]).indexOf(companyId);
  return index >= 0 ? index : null;
}

/** CSS colour for a company (resolves per theme through CSS variables). */
export function companyColor(companyId: string): string {
  const slot = slotOf(companyId);
  return slot === null ? "var(--series-other)" : `var(--series-${slot + 1})`;
}

/** Concrete hex for canvases (WebGL) that cannot read CSS variables. */
export function companyHex(companyId: string, dark: boolean): string {
  const slot = slotOf(companyId);
  if (slot === null) return dark ? OTHER_DARK : OTHER_LIGHT;
  return (dark ? SERIES_DARK : SERIES_LIGHT)[slot] ?? OTHER_LIGHT;
}

/** Sort key so stacks always follow slot order (adjacent pairs are the validated ones). */
export function slotOrder(companyId: string): number {
  return slotOf(companyId) ?? SLOT_COMPANIES.length;
}

/** CSS custom properties for both themes, injected once by the root layout. */
export function paletteCss(): string {
  const vars = (series: readonly string[], other: string) =>
    series.map((hex, i) => `--series-${i + 1}:${hex};`).join("") + `--series-other:${other};`;
  const seq = SEQUENTIAL.map((hex, i) => `--seq-${i}:${hex};`).join("");
  // Dark mode flips the sequential anchor: low values recede toward the dark surface.
  const seqDark = [...SEQUENTIAL]
    .reverse()
    .map((hex, i) => `--seq-${i}:${hex};`)
    .join("");
  return `:root{${vars(SERIES_LIGHT, OTHER_LIGHT)}${seq}}.dark{${vars(SERIES_DARK, OTHER_DARK)}${seqDark}}`;
}
