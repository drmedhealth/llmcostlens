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
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
] as const;

/**
 * Serialises a chart SVG as a standalone file: CSS variables and classes are resolved to
 * concrete values (computed styles), a background and the citation line are added.
 */
export function serializeSvg(
  svg: SVGSVGElement,
  citationText: string,
  background: string,
  ink: string,
): string {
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
  const height = Number(svg.getAttribute("height")) || svg.clientHeight || 400;
  const footer = 28;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height + footer));
  clone.setAttribute("viewBox", `0 0 ${width} ${height + footer}`);
  const ns = "http://www.w3.org/2000/svg";
  const bg = document.createElementNS(ns, "rect");
  bg.setAttribute("width", "100%");
  bg.setAttribute("height", "100%");
  bg.setAttribute("fill", background);
  clone.insertBefore(bg, clone.firstChild);
  const text = document.createElementNS(ns, "text");
  text.setAttribute("x", "8");
  text.setAttribute("y", String(height + footer - 10));
  text.setAttribute("fill", ink);
  text.setAttribute("font-family", "IBM Plex Mono, monospace");
  text.setAttribute("font-size", "10");
  text.textContent = citationText;
  clone.appendChild(text);
  return new XMLSerializer().serializeToString(clone);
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
