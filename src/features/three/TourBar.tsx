"use client";

import { ChevronLeft, ChevronRight, Pause, Play, Route, X } from "lucide-react";
import { useEffect, useState } from "react";

import { TOUR_DWELL, TOUR_LABEL, tourCaption, type TourStop } from "./tour";

export interface TourState {
  active: boolean;
  index: number;
  playing: boolean;
}

/**
 * Tour controller. Plays on its own (one stop every few seconds) only when motion is allowed and
 * 3D is showing; otherwise it steps on Next/Previous only. Pausing is always available (WCAG
 * 2.2.2), and the caption goes to a polite live region.
 */
export function useTour(stops: readonly TourStop[], autoplay: boolean) {
  const [state, setState] = useState<TourState>({ active: false, index: 0, playing: false });
  const count = stops.length;
  const index = Math.min(state.index, Math.max(0, count - 1));
  const playing = state.active && state.playing && autoplay;

  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => {
      setState((s) =>
        s.index + 1 >= count ? { ...s, playing: false } : { ...s, index: s.index + 1 },
      );
    }, TOUR_DWELL * 1000);
    return () => window.clearTimeout(id);
  }, [playing, index, count]);

  return {
    active: state.active && count > 0,
    index,
    playing,
    stop: state.active ? stops[index] : undefined,
    start: () => setState({ active: true, index: 0, playing: autoplay }),
    end: () => setState({ active: false, index: 0, playing: false }),
    next: () => setState((s) => ({ ...s, index: Math.min(count - 1, s.index + 1) })),
    prev: () => setState((s) => ({ ...s, index: Math.max(0, s.index - 1) })),
    toggle: () => setState((s) => ({ ...s, playing: !s.playing })),
  };
}

export type Tour = ReturnType<typeof useTour>;

export function TourBar({
  tour,
  stops,
  autoplay,
}: {
  tour: Tour;
  stops: readonly TourStop[];
  autoplay: boolean;
}) {
  const total = stops.length;
  const caption = tour.stop ? tourCaption(tour.stop, tour.index, total) : "";
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="tour">
      {!tour.active ? (
        <button
          type="button"
          className="btn-outline btn-sm"
          onClick={tour.start}
          disabled={total === 0}
          data-testid="tour-start"
        >
          <Route aria-hidden className="size-3.5" /> Tour launch events
          <span className="font-mono text-[10px] text-muted">({total})</span>
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={tour.prev}
            disabled={tour.index === 0}
            aria-label="Previous tour stop"
          >
            <ChevronLeft aria-hidden className="size-3.5" />
          </button>
          {autoplay && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={tour.toggle}
              aria-pressed={!tour.playing}
              aria-label={tour.playing ? "Pause the tour" : "Play the tour"}
            >
              {tour.playing ? (
                <Pause aria-hidden className="size-3.5" />
              ) : (
                <Play aria-hidden className="size-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={tour.next}
            disabled={tour.index >= total - 1}
            aria-label="Next tour stop"
            data-testid="tour-next"
          >
            <ChevronRight aria-hidden className="size-3.5" />
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={tour.end}
            aria-label="End the tour"
          >
            <X aria-hidden className="size-3.5" />
          </button>
          <span className="num text-xs text-muted">
            {tour.index + 1}/{total}
          </span>
        </div>
      )}
      <p
        aria-live="polite"
        aria-atomic="true"
        className="min-w-0 flex-1 text-sm"
        data-testid="tour-caption"
      >
        {tour.stop ? (
          <>
            <span className="sr-only">{caption}</span>
            <span aria-hidden="true">
              <span className="chip mr-2 px-1.5! py-0! text-[10px] uppercase">
                {TOUR_LABEL[tour.stop.kind]}
              </span>
              <span className="font-semibold text-ink">{tour.stop.title}</span>{" "}
              <span className="text-muted">{tour.stop.detail}</span>
            </span>
          </>
        ) : null}
      </p>
    </div>
  );
}
