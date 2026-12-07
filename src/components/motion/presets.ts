/**
 * Motion presets shared by DOM motion (framer-motion) and the 3D scenes. Plain data, no imports,
 * so the WebGL chunk can use the same feel without pulling in framer-motion.
 */

/** Expo-out: fast start, long settle. The house curve for entrances. */
export const EASE = [0.16, 1, 0.3, 1] as const;

/** Spring presets (stiffness / damping / mass, framer-motion units). */
export const SPRINGS = {
  /** UI chrome: segmented thumbs, toggles. */
  snappy: { type: "spring", stiffness: 500, damping: 38, mass: 1 },
  /** Panels, readouts, cards. */
  gentle: { type: "spring", stiffness: 170, damping: 26, mass: 1 },
  /** Data marks rising into place (3D bars use the same numbers). */
  rise: { type: "spring", stiffness: 120, damping: 14, mass: 1 },
  /** Pointer-following (magnetic buttons, parallax). */
  follow: { type: "spring", stiffness: 260, damping: 18, mass: 0.4 },
} as const;

export type SpringName = keyof typeof SPRINGS;

/** Durations in seconds. */
export const DURATIONS = { fast: 0.18, base: 0.35, slow: 0.6, count: 1.1 } as const;
