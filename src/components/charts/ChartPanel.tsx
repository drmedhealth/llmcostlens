"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Download, Image as ImageIcon, Table2, LineChart } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { citation } from "@/lib/data/citation";
import { cn } from "@/lib/utils/cn";
import {
  downloadBlob,
  serializeSvg,
  slugifyFilename,
  svgToPng,
  toCsv,
  type TableData,
} from "@/lib/viz/exporting";
import { useDataStore } from "@/stores/dataStore";

import { EASE } from "@/components/motion/Motion";

export function useCitation(): string {
  const meta = useDataStore((s) => s.meta);
  return meta
    ? citation(meta)
    : "Source: OpenRouter (openrouter.ai/rankings). Licensed under CC BY 4.0.";
}

function DataTable({ table, caption }: { table: TableData; caption: string }) {
  return (
    <div
      className="max-h-[420px] overflow-auto rounded-xs border border-line/30"
      tabIndex={0}
      role="region"
      aria-label={`${caption} (table)`}
    >
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {table.columns.map((c) => (
              <th key={c.key} scope="col" className={c.numeric ? "n" : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>
              {table.columns.map((c) => (
                <td key={c.key} className={c.numeric ? "n" : undefined}>
                  {row[c.key] ?? "–"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Frame for every chart: title, accessible description, "View as table" alternative, CSV / SVG /
 * PNG export, the CC BY citation line and any caveats. The chart stays mounted while the table
 * shows, so exports work from either view.
 */
export function ChartPanel({
  title,
  subtitle,
  description,
  table,
  notes = [],
  actions,
  children,
  className,
  testId,
  legend,
  citations,
}: {
  title: string;
  subtitle?: ReactNode;
  /** Plain-language summary read by screen readers (what the chart shows). */
  description: string;
  table: TableData;
  notes?: string[];
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
  legend?: ReactNode;
  /** Citation lines to show instead of the OpenRouter one (e.g. both sources, or company sources). */
  citations?: readonly string[];
}) {
  const id = useId();
  // Under reduced motion the panel is shown at once: no fade, so text is never mid-opacity.
  const reduce = useReducedMotion();
  const [asTable, setAsTable] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const defaultCite = useCitation();
  const cites = citations && citations.length > 0 ? citations : [defaultCite];
  const filename = slugifyFilename(title);

  const findSvg = (): SVGSVGElement | null =>
    bodyRef.current?.querySelector("svg[data-chart]") ?? null;
  const colors = () => {
    const style = getComputedStyle(document.documentElement);
    const rgb = (name: string) =>
      `rgb(${style.getPropertyValue(name).trim().split(/\s+/).join(",")})`;
    return { bg: rgb("--c-surface"), ink: rgb("--c-muted") };
  };

  const exportCsv = () =>
    downloadBlob(
      new Blob([toCsv(table, [...cites, ...notes])], { type: "text/csv;charset=utf-8" }),
      `${filename}.csv`,
    );
  const exportSvg = () => {
    const svg = findSvg();
    if (!svg) return toast.error("This chart has no vector view to export.");
    const { bg, ink } = colors();
    const out = serializeSvg(svg, cites, bg, ink);
    downloadBlob(new Blob([out.svg], { type: "image/svg+xml" }), `${filename}.svg`);
  };
  const exportPng = async () => {
    const svg = findSvg();
    if (!svg) return toast.error("This chart has no vector view to export.");
    const { bg, ink } = colors();
    try {
      const out = serializeSvg(svg, cites, bg, ink);
      downloadBlob(await svgToPng(out.svg, out.width, out.height), `${filename}.png`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PNG export failed.");
    }
  };

  return (
    <motion.section
      aria-labelledby={`${id}-title`}
      className={cn("panel flex min-w-0 flex-col p-4 sm:p-5", className)}
      data-testid={testId}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, ease: EASE }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-lg sm:text-xl">
            {title}
          </h2>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {actions}
          <button
            type="button"
            className="btn-outline btn-sm"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
          >
            {asTable ? (
              <LineChart aria-hidden className="size-3.5" />
            ) : (
              <Table2 aria-hidden className="size-3.5" />
            )}
            {asTable ? "View as chart" : "View as table"}
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={exportCsv}
            aria-label={`Download ${title} as CSV`}
          >
            <Download aria-hidden className="size-3.5" /> CSV
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={exportSvg}
            aria-label={`Download ${title} as SVG`}
          >
            <ImageIcon aria-hidden className="size-3.5" /> SVG
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => void exportPng()}
            aria-label={`Download ${title} as PNG`}
          >
            PNG
          </button>
        </div>
      </div>
      <p id={`${id}-desc`} className="sr-only">
        {description}
      </p>
      {legend && !asTable && <div className="mt-3">{legend}</div>}
      <div ref={bodyRef} className="relative mt-3 min-w-0 flex-1">
        <div
          className={asTable ? "hidden" : undefined}
          role="group"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-desc`}
        >
          {children}
        </div>
        {asTable && <DataTable table={table} caption={title} />}
      </div>
      {/* overflow-wrap:anywhere: citations carry long unbreakable URLs (the CC BY licence link)
          that would otherwise push the panel past a 320px viewport. */}
      <div className="mt-3 min-w-0 space-y-1 border-t border-line/25 pt-2.5 font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere] text-muted">
        {cites.map((line) => (
          <p key={line} data-testid="citation">
            {line}
          </p>
        ))}
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </div>
    </motion.section>
  );
}
