"use client";

import { HelpCircle, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { Heatmap } from "@/components/charts/Heatmap";
import { Legend } from "@/components/charts/primitives";
import { Notice } from "@/components/ui/Notice";
import { Segmented } from "@/components/ui/Segmented";
import { compact, longDate, signedPct } from "@/lib/analytics/format";
import { insights } from "@/lib/analytics/insights";
import { TOKENIZER_CAVEAT } from "@/lib/config/site";
import type { Dataset } from "@/lib/data/normalize";
import { companyLabel } from "@/lib/data/normalize";
import { SLOT_COMPANIES, companyColor, companyHex, slotOf } from "@/lib/viz/palette";
import { cn } from "@/lib/utils/cn";
import { DataGate } from "@/features/dashboard/DataGate";

import { galaxyExtent, galaxyInputs, layoutGalaxy, planetsByTokens } from "./galaxy";
import { GalaxyTable, galaxyTable } from "./GalaxyTable";
import { buildGrid, datasetLogDomain, logHeights } from "./grid";
import { SceneBoundary } from "./SceneBoundary";
import { SceneHelp } from "./SceneHelp";
import {
  EXPLORER_MODES,
  parseMode,
  sceneColors,
  type CameraPreset,
  type ExplorerMode,
} from "./sceneTheme";
import type { Cell } from "./scene/Bars";
import type { CameraApi } from "./scene/CameraRig";
import { surfaceRamp } from "./surface";
import { buildTour } from "./tour";
import { TourBar, useTour } from "./TourBar";
import { useSceneGate } from "./useSceneGate";

// three.js stays out of the first-load bundle: the scene loads only when 3D is allowed.
const ExplorerScene = dynamic(() => import("./scene/ExplorerScene"), {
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
const PRESET_KEYS: Record<string, CameraPreset> = {
  "1": "iso",
  "2": "front",
  "3": "top",
  "4": "side",
};
const FILTER_KEYS = [...SLOT_COMPANIES, "rest"] as const;

const MODES: Record<ExplorerMode, { tab: string; title: string; flat: string }> = {
  terrain: { tab: "Terrain", title: "Token terrain", flat: "Heatmap" },
  surface: { tab: "Surface", title: "Token surface", flat: "Heatmap" },
  galaxy: { tab: "Galaxy", title: "Model galaxy", flat: "Table" },
};

/** WAI-ARIA tabs (automatic activation): one tab stop, arrows move between modes. */
function ModeTabs({
  mode,
  onChange,
  panelId,
}: {
  mode: ExplorerMode;
  onChange: (m: ExplorerMode) => void;
  panelId: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = EXPLORER_MODES.length;
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % n
        : e.key === "ArrowLeft"
          ? (i - 1 + n) % n
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    const m = EXPLORER_MODES[next];
    if (m) onChange(m);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="3D view"
      className="flex flex-wrap gap-1 border-b border-line/40"
    >
      {EXPLORER_MODES.map((m, i) => {
        const on = m === mode;
        return (
          <button
            key={m}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${panelId}-tab-${m}`}
            aria-selected={on}
            aria-controls={panelId}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(m)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 font-mono text-xs tracking-wider uppercase transition-colors",
              on ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
            data-testid={`mode-${m}`}
          >
            {MODES[m].tab}
          </button>
        );
      })}
    </div>
  );
}

function Explorer({ ds }: { ds: Dataset }) {
  const params = useSearchParams();
  const router = useRouter();
  const mode = parseMode(params.get("mode"));
  const { ref: gateRef, use3d, running, profile, reduce } = useSceneGate<HTMLDivElement>();
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const api = useRef<CameraApi>(null);
  const panelId = useId();
  const helpId = useId();
  const last = ds.dates.length - 1;
  const [end, setEnd] = useState(last);
  const [span, setSpan] = useState<Span>("30");
  const [preset, setPreset] = useState<CameraPreset>("iso");
  const [nonce, setNonce] = useState(0);
  const [flat, setFlat] = useState(false);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [hoverCell, setHoverCell] = useState<Cell | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [lost, setLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const [settled, setSettled] = useState(false);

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

  // Terrain + surface: one log domain for the whole dataset so scrubbing never rescales.
  const domain = useMemo(() => datasetLogDomain(ds), [ds]);
  const grid = useMemo(() => buildGrid(ds, w, profile.rows, filter), [ds, w, profile.rows, filter]);
  const heights = useMemo(() => logHeights(grid.values, domain), [grid, domain]);
  const rows = useMemo(
    () =>
      grid.rows.map((r) => ({ key: r.key, label: r.label, color: companyHex(r.companyId, dark) })),
    [grid, dark],
  );

  // Galaxy.
  const stars = useMemo(() => {
    const inputs = galaxyInputs(ds, w).filter((m) => filter === null || filter.has(m.companyId));
    return layoutGalaxy(inputs, profile);
  }, [ds, w, filter, profile]);
  const extent = useMemo(() => galaxyExtent(stars), [stars]);
  const planets = useMemo(() => planetsByTokens(stars), [stars]);

  // Launch-events tour (terrain + galaxy), from the code-written insights.
  const notes = useMemo(() => insights(ds), [ds]);
  const available = useMemo(
    () =>
      new Set(mode === "galaxy" ? planets.map((p) => p.planet.key) : grid.rows.map((r) => r.key)),
    [mode, planets, grid],
  );
  const stops = useMemo(() => buildTour(notes, available), [notes, available]);
  const show3d = use3d && !flat && !lost;
  const tour = useTour(stops, show3d && !reduce);
  const tourable = mode !== "surface";
  const focusKey = tourable && tour.active ? (tour.stop?.modelKey ?? null) : picked;

  const setMode = (m: ExplorerMode) => {
    if (m === mode) return;
    tour.end();
    setPicked(null);
    setHoverCell(null);
    setHoverKey(null);
    setSettled(false);
    router.replace(`/terrain?mode=${m}`, { scroll: false });
  };
  const resetCamera = () => {
    setPicked(null);
    tour.end();
    setNonce((n) => n + 1);
  };
  const step = (dir: 1 | -1) => {
    const keys = mode === "galaxy" ? planets.map((p) => p.planet.key) : grid.rows.map((r) => r.key);
    if (keys.length === 0) return;
    const at = focusKey ? keys.indexOf(focusKey) : -1;
    const next = at < 0 ? (dir > 0 ? 0 : keys.length - 1) : (at + dir + keys.length) % keys.length;
    tour.end();
    setPicked(keys[next] ?? null);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const c = api.current;
    const preset = PRESET_KEYS[event.key];
    const keys: Record<string, () => void> = {
      ArrowLeft: () => c?.orbit(-0.15, 0),
      ArrowRight: () => c?.orbit(0.15, 0),
      ArrowUp: () => c?.orbit(0, -0.1),
      ArrowDown: () => c?.orbit(0, 0.1),
      "+": () => c?.zoom(0.88),
      "=": () => c?.zoom(0.88),
      "-": () => c?.zoom(1.14),
      _: () => c?.zoom(1.14),
      "0": resetCamera,
      Home: resetCamera,
      "?": () => setHelpOpen((o) => !o),
      Escape: () => (helpOpen ? setHelpOpen(false) : resetCamera()),
      "[": () => mode !== "surface" && step(-1),
      "]": () => mode !== "surface" && step(1),
    };
    const fn = preset
      ? () => {
          setPreset(preset);
          setPicked(null);
          setNonce((n) => n + 1);
        }
      : keys[event.key];
    if (!fn) return;
    event.preventDefault();
    fn();
  };

  const toggle = (key: string) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Readouts.
  const cellRow = hoverCell ? grid.rows[hoverCell.row] : undefined;
  const focusRowIdx =
    mode === "terrain" && focusKey ? grid.rows.findIndex((r) => r.key === focusKey) : -1;
  const barReadout =
    mode !== "galaxy"
      ? cellRow && hoverCell
        ? {
            row: cellRow,
            col: hoverCell.col,
            value: grid.values[hoverCell.row]?.[hoverCell.col] ?? 0,
          }
        : focusRowIdx >= 0
          ? {
              row: grid.rows[focusRowIdx],
              col: grid.dates.length - 1,
              value: grid.values[focusRowIdx]?.[grid.dates.length - 1] ?? 0,
            }
          : null
      : null;
  const focusedPlanet =
    mode === "galaxy" ? planets.find((p) => p.planet.key === focusKey) : undefined;
  const hoveredPlanet =
    mode === "galaxy" ? planets.find((p) => p.planet.key === hoverKey) : undefined;
  const focusedStar =
    mode === "galaxy" && focusKey?.startsWith("star:")
      ? stars.find((s) => `star:${s.companyId}` === focusKey)
      : undefined;

  const gridTable = {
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
  const companyLegend = [
    ...new Map(
      (mode === "galaxy"
        ? stars.map((s) => ({ companyId: s.companyId, company: s.company }))
        : grid.rows
      ).map((r) => [slotOf(r.companyId) === null ? "other" : r.companyId, r]),
    ).entries(),
  ].map(([k, r]) => ({
    key: k,
    label: k === "other" ? "Other companies" : r.company,
    color: companyColor(k),
  }));
  const c = sceneColors(dark);
  const ramp = surfaceRamp(dark);

  const legend = !show3d ? undefined : mode === "surface" ? (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]" data-testid="legend">
      <span className="inline-flex items-center gap-2">
        <span className="text-muted">tokens/day (log)</span>
        <span className="num text-xs">{compact(domain ? 10 ** domain.lo : 0)}</span>
        <span aria-hidden className="inline-flex">
          {ramp.map((hex) => (
            <span key={hex} className="inline-block h-2.5 w-5" style={{ backgroundColor: hex }} />
          ))}
        </span>
        <span className="num text-xs">{compact(domain ? 10 ** domain.hi : 0)}</span>
      </span>
      <span className="text-muted">
        Height and colour both = tokens. One ridgeline per model; ranks run back to front.
      </span>
    </div>
  ) : mode === "galaxy" ? (
    <div className="space-y-2" data-testid="legend">
      <Legend items={companyLegend} />
      <ul
        className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-muted"
        aria-label="How to read the galaxy"
      >
        <li>Star = company · planet = model</li>
        <li>Planet size ∝ √tokens (area ∝ tokens)</li>
        <li>Orbit = rank inside the company (inner = bigger)</li>
        <li>Speed = 7-day growth; clockwise = shrinking, still = flat</li>
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block size-3 rounded-full border-2"
            style={{ borderColor: c.accent }}
          />
          Ring = new model (first traffic in the last 14 days)
        </li>
      </ul>
    </div>
  ) : (
    <div className="space-y-2" data-testid="legend">
      <Legend items={companyLegend} />
      <p className="text-[12.5px] text-muted">
        Bar height = tokens/day on a log scale (one scale for every window). Rank 1 at the back.
      </p>
    </div>
  );

  const subtitle =
    mode === "galaxy"
      ? `Top ${stars.length} companies and their top models, ${longDate(ds.dates[w.start])} to ${longDate(ds.dates[w.end])}.`
      : `Top ${grid.rows.length} models (rows) by day (columns). ${show3d ? (mode === "surface" ? "Surface height" : "Bar height") : "Colour"} = tokens on a log scale.`;
  const description =
    mode === "galaxy"
      ? `Galaxy of ${stars.length} companies. Largest: ${stars[0]?.company ?? "none"} with ${compact(stars[0]?.tokens ?? 0)} tokens. Each model orbits its company; the table view lists every model with tokens and 7-day growth.`
      : `Models by day grid of tokens from ${ds.dates[w.start] ?? ""} to ${ds.dates[w.end] ?? ""}. Largest model: ${grid.rows[0]?.label ?? "none"}.`;
  const focusAnnouncement = focusedPlanet
    ? `Focused ${focusedPlanet.planet.label}, ${focusedPlanet.planet.company}: ${compact(focusedPlanet.planet.tokens)} tokens.`
    : focusedStar
      ? `Focused ${focusedStar.company}: ${focusedStar.planets.length} models.`
      : barReadout && focusRowIdx >= 0 && !hoverCell
        ? `Focused ${barReadout.row?.label ?? ""}: ${compact(barReadout.value)} tokens on ${longDate(grid.dates[barReadout.col])}.`
        : "";
  const instructions = `3D ${MODES[mode].title.toLowerCase()}. Arrow keys orbit, plus and minus zoom, 1 to 4 pick a camera preset, 0 resets${
    mode === "surface" ? "" : ", square brackets step through models, Escape clears the focus"
  }, question mark shows all controls. The same data is in the ${MODES[mode].flat.toLowerCase()} and the table view.`;

  return (
    <div className="space-y-4">
      <ModeTabs mode={mode} onChange={setMode} panelId={panelId} />
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${panelId}-tab-${mode}`}
        className="space-y-4"
      >
        <div className="panel flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              label="View"
              size="sm"
              value={show3d ? "3d" : "flat"}
              onChange={(v) => {
                setFlat(v === "flat");
                if (v === "3d") setLost(false);
              }}
              options={[
                { value: "3d", label: use3d ? "3D" : "3D (off)" },
                { value: "flat", label: MODES[mode].flat },
              ]}
            />
            <Segmented label="Span" size="sm" value={span} onChange={setSpan} options={SPANS} />
            {show3d && (
              <Segmented
                label="Camera preset"
                size="sm"
                value={preset}
                onChange={(p) => {
                  setPreset(p);
                  setPicked(null);
                  setNonce((n) => n + 1);
                }}
                options={PRESETS}
              />
            )}
            {show3d && (
              <button type="button" className="btn-ghost btn-sm" onClick={resetCamera}>
                <RotateCcw aria-hidden className="size-3.5" /> Reset view
              </button>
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
          {tourable && <TourBar tour={tour} stops={stops} autoplay={show3d && !reduce} />}
        </div>
        {lost && (
          <Notice tone="warn" title="The 3D view stopped" role="status">
            The browser dropped the graphics context, so you are seeing the flat view.{" "}
            <button
              type="button"
              className="btn-outline ml-1 btn-sm"
              onClick={() => {
                setLost(false);
                setSettled(false);
                setCanvasKey((k) => k + 1);
              }}
            >
              Try 3D again
            </button>
          </Notice>
        )}
        <ChartPanel
          title={
            show3d ? MODES[mode].title : `${MODES[mode].title} (${MODES[mode].flat.toLowerCase()})`
          }
          subtitle={subtitle}
          description={description}
          table={mode === "galaxy" ? galaxyTable(stars) : gridTable}
          notes={[
            TOKENIZER_CAVEAT,
            mode === "galaxy"
              ? "Planet size uses a minimum radius so the smallest models stay visible; read exact values in the table."
              : "Log scale: a bar twice as tall is many times more tokens.",
          ]}
          legend={legend}
          testId="terrain"
        >
          <div ref={gateRef}>
            {show3d ? (
              <div className="relative">
                {/* The canvas is a mouse widget; this wrapper gives it keyboard control (application role). */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
                <div
                  tabIndex={0}
                  onKeyDown={onKey}
                  role="application"
                  aria-label={instructions}
                  aria-describedby={helpOpen ? helpId : undefined}
                  className="chart-mark relative h-[480px] w-full overflow-hidden sm:h-[580px]"
                  data-testid="terrain-3d"
                  data-mode={mode}
                  data-stars={mode === "galaxy" ? stars.length : undefined}
                  data-scene-state={settled ? "ready" : "loading"}
                  style={{ cursor: hoverCell || hoverKey ? "pointer" : undefined }}
                >
                  <div aria-hidden="true" className="absolute inset-0">
                    <SceneBoundary key={canvasKey} fallback={null} onError={() => setLost(true)}>
                      <ExplorerScene
                        mode={mode}
                        quality={profile}
                        running={running}
                        dark={dark}
                        instant={reduce}
                        preset={preset}
                        presetNonce={nonce}
                        heights={heights}
                        rows={rows}
                        dates={grid.dates}
                        domain={domain}
                        stars={stars}
                        galaxyExtent={extent}
                        focusKey={focusKey}
                        hoverKey={hoverKey}
                        onHoverCell={setHoverCell}
                        onSelectCell={(cell) => {
                          const key = grid.rows[cell.row]?.key;
                          if (key) router.push(`/models?m=${encodeURIComponent(key)}`);
                        }}
                        onHoverPlanet={setHoverKey}
                        onSelectPlanet={(key) => {
                          tour.end();
                          setPicked(key);
                        }}
                        api={api}
                        onContextLost={() => setLost(true)}
                        onSettled={() => setSettled(true)}
                      />
                    </SceneBoundary>
                  </div>
                  {barReadout?.row && (
                    <div
                      aria-hidden="true"
                      className="scene-readout pointer-events-none absolute top-3 left-3 max-w-[70%]"
                      data-testid="scene-readout"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block size-2.5"
                          style={{ backgroundColor: companyColor(barReadout.row.companyId) }}
                        />
                        <span className="truncate font-semibold">{barReadout.row.label}</span>
                      </div>
                      <div className="text-muted">
                        {barReadout.row.company} · {longDate(grid.dates[barReadout.col])}
                      </div>
                      <div className="num">{compact(barReadout.value)} tokens</div>
                    </div>
                  )}
                  {hoveredPlanet && hoveredPlanet.planet.key !== focusKey && (
                    <div
                      aria-hidden="true"
                      className="scene-readout pointer-events-none absolute top-3 left-3 max-w-[70%]"
                      data-testid="scene-readout"
                    >
                      <span className="font-semibold">{hoveredPlanet.planet.label}</span>
                      <span className="text-muted">
                        {" "}
                        · {compact(hoveredPlanet.planet.tokens)} tokens · click to fly
                      </span>
                    </div>
                  )}
                  <p className="pointer-events-none absolute right-3 bottom-2 font-mono text-[10px] text-muted">
                    drag to orbit · scroll to zoom · <span className="kbd">?</span> controls
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-outline absolute top-3 right-3 z-10 btn-sm"
                  aria-expanded={helpOpen}
                  aria-controls={helpId}
                  onClick={() => setHelpOpen((o) => !o)}
                  data-testid="help-toggle"
                >
                  <HelpCircle aria-hidden className="size-3.5" /> Controls
                </button>
                <SceneHelp
                  id={helpId}
                  mode={mode}
                  open={helpOpen}
                  onClose={() => setHelpOpen(false)}
                />
                {(focusedPlanet || focusedStar) && (
                  <div
                    className="scene-readout absolute bottom-3 left-3 z-10 w-[min(20rem,calc(100%-1.5rem))] p-3 font-sans text-sm"
                    data-testid="planet-readout"
                  >
                    {focusedPlanet ? (
                      <>
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden
                            className="inline-block size-3 rounded-full"
                            style={{
                              backgroundColor: companyColor(focusedPlanet.planet.companyId),
                            }}
                          />
                          <span className="font-semibold">{focusedPlanet.planet.label}</span>
                          {focusedPlanet.planet.isNew && (
                            <span className="chip px-1.5! py-0! text-[10px]">NEW</span>
                          )}
                        </div>
                        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 font-mono text-xs">
                          <dt className="text-muted">Company</dt>
                          <dd>{focusedPlanet.planet.company}</dd>
                          <dt className="text-muted">Tokens</dt>
                          <dd className="num">{compact(focusedPlanet.planet.tokens)} in window</dd>
                          <dt className="text-muted">7-day growth</dt>
                          <dd className="num">
                            {focusedPlanet.planet.growth === null
                              ? "–"
                              : signedPct(focusedPlanet.planet.growth)}
                          </dd>
                          <dt className="text-muted">Orbit</dt>
                          <dd className="num">#{focusedPlanet.planet.rank} in company</dd>
                        </dl>
                        <div className="mt-2 flex gap-2">
                          <Link
                            href={`/models?m=${encodeURIComponent(focusedPlanet.planet.key)}`}
                            className="btn-accent btn-sm"
                          >
                            Open model
                          </Link>
                          <button type="button" className="btn-ghost btn-sm" onClick={resetCamera}>
                            Back <span className="kbd">Esc</span>
                          </button>
                        </div>
                      </>
                    ) : focusedStar ? (
                      <>
                        <div className="font-semibold">{focusedStar.company}</div>
                        <p className="font-mono text-xs text-muted">
                          {compact(focusedStar.tokens)} tokens · {focusedStar.planets.length} models
                          shown
                        </p>
                        <button
                          type="button"
                          className="btn-ghost mt-1 btn-sm"
                          onClick={resetCamera}
                        >
                          Back <span className="kbd">Esc</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
                <p aria-live="polite" className="sr-only">
                  {focusAnnouncement}
                </p>
              </div>
            ) : mode === "galaxy" ? (
              <GalaxyTable stars={stars} />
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
    </div>
  );
}

export function TerrainView() {
  return (
    <div className="container-page py-8">
      <DataGate>{(ds) => <Explorer ds={ds} />}</DataGate>
    </div>
  );
}
