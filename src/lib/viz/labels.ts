/**
 * Collision-free placement for point labels along one axis (e.g. launch markers on a chart).
 * Render each label with text-anchor "start" at `left` (it is always the left edge).
 */

export interface LabelRequest {
  /** Anchor position in px (the marker). */
  x: number;
  /** Label width in px (measured or estimated with `estimateTextWidth`). */
  width: number;
}

export interface LabelPlacement {
  /** Row index, 0 = top. Null when no row had room: show a numbered marker instead. */
  lane: number | null;
  /** "start" draws to the right of the marker, "end" to the left. */
  anchor: "start" | "end";
  /** Left and right edges of the label in px (for the chosen side). */
  left: number;
  right: number;
}

/** Monospace glyphs are ~0.6em wide; sans text averages a little less. */
export function estimateTextWidth(text: string, fontSize: number, mono = true): number {
  return Math.ceil(text.length * fontSize * (mono ? 0.6 : 0.55));
}

/**
 * Greedy lane assignment. Labels are taken left to right; each goes in the first lane where it
 * does not overlap a placed label (with `gap` px clearance), on the right of its marker if it
 * fits inside [0, bound], else on the left. Labels that fit nowhere get `lane: null`.
 */
export function placeLabels(
  requests: readonly LabelRequest[],
  options: { lanes: number; bound: number; offset?: number; gap?: number },
): LabelPlacement[] {
  const { lanes, bound, offset = 8, gap = 6 } = options;
  const occupied: [number, number][][] = Array.from({ length: Math.max(0, lanes) }, () => []);
  const order = requests.map((r, i) => ({ r, i })).sort((a, b) => a.r.x - b.r.x);
  const result: LabelPlacement[] = requests.map((r) => ({
    lane: null,
    anchor: "start",
    left: r.x,
    right: r.x,
  }));
  const free = (lane: [number, number][], left: number, right: number) =>
    lane.every(([l, r]) => right + gap <= l || left >= r + gap);

  for (const { r, i } of order) {
    const sides: { anchor: "start" | "end"; left: number; right: number }[] = [
      { anchor: "start", left: r.x + offset, right: r.x + offset + r.width },
      { anchor: "end", left: r.x - offset - r.width, right: r.x - offset },
    ];
    const inBounds = sides.filter((s) => s.left >= 0 && s.right <= bound);
    // Neither side fits (label wider than the room on both sides): slide it inside the bounds.
    const slid = Math.max(0, Math.min(r.x + offset, bound - r.width));
    const candidates =
      inBounds.length > 0
        ? inBounds
        : [{ anchor: "start" as const, left: slid, right: slid + r.width }];
    let placed = false;
    for (let lane = 0; lane < occupied.length && !placed; lane++) {
      const row = occupied[lane];
      if (!row) continue;
      for (const side of candidates) {
        if (!free(row, side.left, side.right)) continue;
        row.push([side.left, side.right]);
        result[i] = { lane, ...side };
        placed = true;
        break;
      }
    }
    if (!placed) {
      const side = candidates[0] ?? sides[0];
      if (side) result[i] = { lane: null, ...side };
    }
  }
  return result;
}
