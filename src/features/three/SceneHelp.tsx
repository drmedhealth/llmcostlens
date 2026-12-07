"use client";

import { Keyboard, X } from "lucide-react";

import type { ExplorerMode } from "./sceneTheme";

const COMMON: [string, string][] = [
  ["← →", "Orbit left / right"],
  ["↑ ↓", "Tilt up / down"],
  ["+ −", "Zoom in / out"],
  ["1 – 4", "Camera presets: iso, front, top, side"],
  ["0", "Reset the camera"],
  ["?", "Show or hide this help"],
];

const BY_MODE: Record<ExplorerMode, [string, string][]> = {
  terrain: [
    ["Mouse", "Drag to orbit, scroll to zoom, right-drag to pan, hover a bar for its value"],
    ["[ ]", "Step the focus through the top models (latest day)"],
    ["Esc", "Clear the focus and reset the camera"],
  ],
  surface: [["Mouse", "Drag to orbit, scroll to zoom, hover the surface for its value"]],
  galaxy: [
    [
      "Mouse",
      "Drag to orbit, scroll to zoom, click a planet to fly to it, click a star for its system",
    ],
    ["[ ]", "Fly to the previous / next planet"],
    ["Esc", "Leave the planet and reset the camera"],
  ],
};

/** Keyboard and mouse help for the 3D explorer. Visible panel, not a tooltip. */
export function SceneHelp({
  mode,
  open,
  onClose,
  id,
}: {
  mode: ExplorerMode;
  open: boolean;
  onClose: () => void;
  id: string;
}) {
  if (!open) return null;
  const rows = [...COMMON, ...BY_MODE[mode]];
  return (
    <section
      id={id}
      aria-label="3D controls"
      className="scene-readout absolute top-3 right-3 z-20 w-[min(22rem,calc(100%-1.5rem))] p-3"
      data-testid="scene-help"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-mono text-[11px] tracking-wider uppercase">
          <Keyboard aria-hidden className="size-3.5" /> Controls
        </h3>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={onClose}
          aria-label="Close help"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-sans text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt>
              <span className="kbd">{k}</span>
            </dt>
            <dd className="text-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 font-sans text-xs text-muted">
        Prefer flat? The heatmap (or the galaxy table) and “View as table” show the same numbers.
      </p>
    </section>
  );
}
