/** Chart exports (CSV / SVG / PNG). Every export carries the data citation. */

export interface TableColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export type TableRow = Record<string, string | number | null>;

export interface TableData {
  columns: TableColumn[];
  rows: TableRow[];
}

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const text = String(value);
  // Neutralise spreadsheet formula injection from model names, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(text) && typeof value === "string" ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** RFC 4180 CSV with the citation (and any caveats) as trailing comment lines. */
export function toCsv(table: TableData, notes: readonly string[]): string {
  const lines = [table.columns.map((c) => csvCell(c.label)).join(",")];
  for (const row of table.rows) lines.push(table.columns.map((c) => csvCell(row[c.key])).join(","));
  for (const note of notes) lines.push(`# ${note.replace(/[\r\n]+/g, " ")}`);
  return `${lines.join("\r\n")}\r\n`;
}

export function slugifyFilename(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "chart"
  );
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PAINT_PROPS = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linejoin",
  "paint-order",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
] as const;

/** Citation footer typography for SVG/PNG exports (monospace, so width is predictable). */
export const EXPORT_CITE = {
  fontSize: 11,
  /** IBM Plex Mono advance width is 0.6em. */
  charWidth: 6.6,
  lineHeight: 15,
  padX: 10,
  padTop: 12,
  padBottom: 10,
} as const;

/**
 * Greedy word wrap to `maxChars` per line. Words longer than a line (long URLs) are hard-split so
 * nothing ever runs past the export edge. Each input paragraph starts on a new line.
 */
export function wrapLines(paragraphs: readonly string[], maxChars: number): string[] {
  const limit = Math.max(8, Math.floor(maxChars));
  const out: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    let line = "";
    for (let word of words) {
      while (word.length > limit) {
        if (line) {
          out.push(line);
          line = "";
        }
        out.push(word.slice(0, limit));
        word = word.slice(limit);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= limit) line = `${line} ${word}`;
      else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/** Citation lines wrapped to an export of `width` px, and the footer height they need. */
export function citationFooter(
  citations: readonly string[],
  width: number,
): { lines: string[]; height: number } {
  const usable = Math.max(80, width - EXPORT_CITE.padX * 2);
  const lines = wrapLines(citations, usable / EXPORT_CITE.charWidth);
  const height = EXPORT_CITE.padTop + lines.length * EXPORT_CITE.lineHeight + EXPORT_CITE.padBottom;
  return { lines, height };
}

export interface SerializedSvg {
  svg: string;
  width: number;
  height: number;
}

/**
 * Serialises a chart SVG as a standalone file: CSS variables and classes are resolved to
 * concrete values (computed styles), a background is added and every citation is drawn in full,
 * wrapped to the chart width, in a footer that grows to fit.
 */
export function serializeSvg(
  svg: SVGSVGElement,
  citations: readonly string[],
  background: string,
  ink: string,
): SerializedSvg {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const sourceNodes = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll("*"))];
  sourceNodes.forEach((node, i) => {
    const target = cloneNodes[i];
    if (!target || !(node instanceof SVGElement)) return;
    const style = getComputedStyle(node);
    for (const prop of PAINT_PROPS) {
      const value = style.getPropertyValue(prop);
      if (value) target.setAttribute(prop, value);
    }
    target.removeAttribute("class");
  });
  const width = Number(svg.getAttribute("width")) || svg.clientWidth || 800;
  const chartHeight = Number(svg.getAttribute("height")) || svg.clientHeight || 400;
  const footer = citationFooter(citations, width);
  const height = chartHeight + footer.height;
  // Declared in the XMLNS namespace so the serializer treats it as the default namespace and
  // never writes a second, duplicate xmlns attribute (which makes the file invalid XML).
  clone.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const ns = "http://www.w3.org/2000/svg";
  const bg = document.createElementNS(ns, "rect");
  bg.setAttribute("width", "100%");
  bg.setAttribute("height", "100%");
  bg.setAttribute("fill", background);
  clone.insertBefore(bg, clone.firstChild);
  const text = document.createElementNS(ns, "text");
  text.setAttribute("fill", ink);
  text.setAttribute("font-family", "IBM Plex Mono, ui-monospace, monospace");
  text.setAttribute("font-size", String(EXPORT_CITE.fontSize));
  footer.lines.forEach((line, i) => {
    const span = document.createElementNS(ns, "tspan");
    span.setAttribute("x", String(EXPORT_CITE.padX));
    span.setAttribute(
      "y",
      String(chartHeight + EXPORT_CITE.padTop + (i + 1) * EXPORT_CITE.lineHeight - 4),
    );
    span.textContent = line;
    text.appendChild(span);
  });
  clone.appendChild(text);
  return { svg: new XMLSerializer().serializeToString(clone), width, height };
}

/** Renders serialised SVG to a 2x PNG blob. */
export async function svgToPng(svgText: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not render the chart image."));
      image.src = url;
    });
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");
    ctx.scale(scale, scale);
    ctx.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed."))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
