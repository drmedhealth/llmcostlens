"use client";

import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { Heatmap } from "@/components/charts/Heatmap";
import { Legend } from "@/components/charts/primitives";
import { Segmented } from "@/components/ui/Segmented";
import { compact, longDate } from "@/lib/analytics/format";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import type { Dataset } from "@/lib/data/normalize";
import { SLOT_COMPANIES, companyColor, slotOf } from "@/lib/viz/palette";
import { companyLabel } from "@/lib/data/normalize";
import { DataGate } from "@/features/dashboard/DataGate";

import type { CameraPreset } from "./BarFieldScene";
import { buildGrid, logHeights, rowColors } from "./grid";
import { useSceneGate } from "./useSceneGate";

const TerrainScene = dynamic(() => import("./BarFieldScene").then((m) => m.TerrainScene), {
  ssr: false,
  loading: () => <div className="skeleton absolute inset-8" />,
});

const SPANS = [
  { value: "30", label: "30 days" },
  { value: "60", label: "60 days" },
  { value: "90", label: "90 days" },
] as const;
type Span = (typeof SPANS)[number]["value"];
const PRESETS: { value: CameraPreset; label: string }[] = [
  { value: "iso", label: "Iso" },
  { value: "front", label: "Front" },
  { value: "top", label: "Top" },
  { value: "side", label: "Side" },
];
const FILTER_KEYS = [...SLOT_COMPANIES, "rest"] as const;

function Terrain({ ds }: { ds: Dataset }) {
  const { ref: gateRef, use3d, running, quality, reduce } = useSceneGate<HTMLDivElement>();
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const controls = useRef<OrbitControlsImpl | null>(null);
  const last = ds.dates.length - 1;
  const [end, setEnd] = useState(last);
  const [span, setSpan] = useState<Span>("30");
  const [preset, setPreset] = useState<CameraPreset>("iso");
  const [view, setView] = useState<"3d" | "heatmap">("3d");
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);

  const endIdx = Math.min(end, last);
  const w = useMemo(
    () => ({ start: Math.max(0, endIdx - Number(span) + 1), end: endIdx }),
    [endIdx, span],
  );
  const filter = useMemo(() => {
    if (off.size === 0) return null;
    const ids = new Set(ds.models.map((m) => m.companyId));
    return new Set([...ids].filter((id) => !off.has(slotOf(id) === null ? "rest" : id)));
  }, [off, ds]);
  const topN = quality === "low" ? 12 : 24;
  const grid = useMemo(() => buildGrid(ds, w, topN, filter), [ds, w, topN, filter]);
  const heights = useMemo(() => logHeights(grid.values), [grid]);
  const colors = useMemo(() => rowColors(grid, dark), [grid, dark]);
  const show3d = use3d && view === "3d";

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const c = controls.current;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => c?.setAzimuthalAngle(c.getAzimuthalAngle() - 0.15),
      ArrowRight: () => c?.setAzimuthalAngle(c.getAzimuthalAngle() + 0.15),
      ArrowUp: () => c?.setPolarAngle(Math.max(0.1, c.getPolarAngle() - 0.1)),
      ArrowDown: () => c?.setPolarAngle(Math.min(Math.PI / 2.05, c.getPolarAngle() + 0.1)),
      "+": () => c?.object.position.multiplyScalar(0.9),
      "=": () => c?.object.position.multiplyScalar(0.9),
      "-": () => c?.object.position.multiplyScalar(1.1),
      "1": () => setPreset("iso"),
      "2": () => setPreset("front"),
      "3": () => setPreset("top"),
      "4": () => setPreset("side"),
    };
    const fn = keys[event.key];
    if (!fn) return;
    event.preventDefault();
    fn();
    c?.update();
  };

  const toggle = (key: string) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const row = hover ? grid.rows[hover.row] : undefined;
  const table = {
    columns: [
      { key: "model", label: "Model" },
      { key: "company", label: "Company" },
      ...grid.dates.map((d) => ({ key: d, label: d, numeric: true })),
    ],
    rows: grid.rows.map((r, i) => ({
      model: r.label,
      company: r.company,
      ...Object.fromEntries(grid.dates.map((d, j) => [d, grid.values[i]?.[j] ?? 0])),
    })),
  };

  return (
    <div className="space-y-4">
      <div className="panel flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="View"
            size="sm"
            value={show3d ? "3d" : "heatmap"}
            onChange={(v) => setView(v)}
            options={[
              { value: "3d", label: use3d ? "3D terrain" : "3D (off)" },
              { value: "heatmap", label: "Heatmap" },
            ]}
          />
          <Segmented label="Span" size="sm" value={span} onChange={setSpan} options={SPANS} />
          {show3d && (
            <Segmented
              label="Camera preset"
              size="sm"
              value={preset}
              onChange={setPreset}
              options={PRESETS}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="terrain-end"
            className="font-mono text-[11px] tracking-wider text-muted uppercase"
          >
            Window ends
          </label>
          <input
            id="terrain-end"
            type="range"
            min={Math.min(last, Number(span) - 1)}
            max={last}
            value={endIdx}
            onChange={(e) => setEnd(Number(e.target.value))}
            aria-valuetext={longDate(ds.dates[endIdx])}
            className="w-64 max-w-full accent-[rgb(var(--c-accent-text))]"
            data-testid="time-scrubber"
          />
          <output className="num text-sm">
            {longDate(ds.dates[w.start])} to {longDate(ds.dates[w.end])}
          </output>
        </div>
        <fieldset className="flex flex-wrap items-center gap-1.5">
          <legend className="sr-only">Companies shown</legend>
          {FILTER_KEYS.map((key) => {
            const on = !off.has(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(key)}
                className={`chip ${on ? "" : "line-through opacity-50"}`}
              >
                <span
                  aria-hidden
                  className="inline-block size-2.5"
                  style={{ backgroundColor: companyColor(key === "rest" ? "other" : key) }}
                />
                {key === "rest" ? "Other companies" : companyLabel(key)}
              </button>
            );
          })}
        </fieldset>
      </div>
      <ChartPanel
        title={show3d ? "Token terrain" : "Token heatmap"}
        subtitle={`Top ${grid.rows.length} models (rows) by day (columns). ${show3d ? "Bar height" : "Colour"} = tokens on a log scale.`}
        description={`Models by day grid of tokens from ${ds.dates[w.start] ?? ""} to ${ds.dates[w.end] ?? ""}. Largest model: ${grid.rows[0]?.label ?? "none"}.`}
        table={table}
        notes={[TOKENIZER_CAVEAT, "Log scale: a bar twice as tall is many times more tokens."]}
        legend={
          show3d ? (
            <Legend
              items={[
                ...new Map(
                  grid.rows.map((r) => [slotOf(r.companyId) === null ? "other" : r.companyId, r]),
                ).entries(),
              ].map(([k, r]) => ({
                key: k,
                label: k === "other" ? "Other companies" : r.company,
                color: companyColor(k),
              }))}
            />
          ) : undefined
        }
        testId="terrain"
      >
        <div ref={gateRef}>
          {show3d ? (
            // The canvas is a mouse widget; this wrapper gives it keyboard control (application role).
            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
            <div
              tabIndex={0}
              onKeyDown={onKey}
              role="application"
              aria-label="3D terrain. Arrow keys orbit, plus and minus zoom, 1 to 4 pick a camera preset. The same data is in the table view and the heatmap."
              className="chart-mark relative h-[460px] w-full sm:h-[560px]"
              data-testid="terrain-3d"
            >
              <div aria-hidden="true" className="absolute inset-0">
                <TerrainScene
                  heights={heights}
                  colors={colors}
                  onHover={setHover}
                  animate={!reduce}
                  dark={dark}
                  preset={preset}
                  controls={controls}
                  running={running}
                />
              </div>
              {row && hover && (
                <div className="pointer-events-none absolute top-3 left-3 rounded-xs border border-ink/70 bg-surface px-2.5 py-1.5 font-mono text-[11px]">
                  <span className="font-semibold text-ink">{row.label}</span>
                  <span className="text-muted"> · {grid.dates[hover.col]} · </span>
                  <span className="text-ink">
                    {compact(grid.values[hover.row]?.[hover.col] ?? 0)} tokens
                  </span>
                </div>
              )}
              <p className="pointer-events-none absolute right-3 bottom-2 font-mono text-[10px] text-muted">
                drag to orbit · scroll to zoom · <span className="kbd">←</span>{" "}
                <span className="kbd">→</span> <span className="kbd">1</span>-
                <span className="kbd">4</span>
              </p>
            </div>
          ) : (
            <div data-testid="terrain-heatmap">
              <Heatmap
                dates={grid.dates}
                rows={grid.rows.map((r, i) => ({
                  key: r.key,
                  label: r.label,
                  values: grid.values[i] ?? [],
                }))}
                format={compact}
              />
            </div>
          )}
        </div>
      </ChartPanel>
    </div>
  );
}

export function TerrainView() {
  return (
    <div className="container-page py-8">
      <DataGate>{(ds) => <Terrain ds={ds} />}</DataGate>
    </div>
  );
}
