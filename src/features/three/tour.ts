/**
 * "Launch events" fly-through: the biggest movers and the new entrants, in the order and wording
 * of `insights()` (computed from the data, never from the AI). Pure; the scenes resolve each
 * stop to a camera target.
 */
import type { Insight, InsightKind } from "@/lib/analytics/insights";

export type TourKind = Extract<InsightKind, "mover-up" | "mover-down" | "entrant" | "leader">;

export interface TourStop {
  id: string;
  kind: TourKind;
  modelKey: string;
  title: string;
  detail: string;
}

const TOUR_KINDS: ReadonlySet<InsightKind> = new Set(["mover-up", "mover-down", "entrant"]);

/**
 * Tour stops for the models the scene can show (`available`). Movers and entrants keep the
 * insights order (gainers, losers, entrants); duplicates are dropped. With no movers or entrants
 * in view, the tour falls back to the leader so the button never leads nowhere.
 */
export function buildTour(
  items: readonly Insight[],
  available: ReadonlySet<string>,
  max = 6,
): TourStop[] {
  const seen = new Set<string>();
  const pick = (kinds: (k: InsightKind) => boolean) =>
    items
      .filter((it): it is Insight & { modelKey: string } =>
        Boolean(it.modelKey && kinds(it.kind) && available.has(it.modelKey)),
      )
      .filter((it) => (seen.has(it.modelKey) ? false : (seen.add(it.modelKey), true)))
      .map((it) => ({
        id: it.id,
        kind: it.kind as TourKind,
        modelKey: it.modelKey,
        title: it.title,
        detail: it.detail,
      }));
  const stops = pick((k) => TOUR_KINDS.has(k)).slice(0, max);
  return stops.length > 0 ? stops : pick((k) => k === "leader").slice(0, 1);
}

/** Caption announced for a stop: "2 of 5. Title. Detail" */
export function tourCaption(stop: TourStop, index: number, total: number): string {
  return `${index + 1} of ${total}. ${stop.title}. ${stop.detail}`;
}

export const TOUR_LABEL: Readonly<Record<TourKind, string>> = {
  "mover-up": "Gainer",
  "mover-down": "Faller",
  entrant: "New entrant",
  leader: "Leader",
};

/** Seconds per stop when the tour plays on its own. */
export const TOUR_DWELL = 5.5;
