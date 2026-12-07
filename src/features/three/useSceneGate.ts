"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useSettingsStore } from "@/stores/settingsStore";

import { qualityProfile } from "./quality";

let webglCache: boolean | null = null;
function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    const canvas = document.createElement("canvas");
    webglCache = Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    webglCache = false;
  }
  return webglCache;
}
const noop = () => () => {};

/**
 * Whether to mount 3D, and whether it may render right now. 3D is off under reduced motion,
 * with the Settings switch off, or without WebGL. Rendering stops (frameloop "never") when the
 * canvas is offscreen or the tab is hidden. `profile` turns the quality setting into dpr,
 * shadows, particle counts and mesh sizes.
 */
export function useSceneGate<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const reduce = useReducedMotion();
  const quality = useSettingsStore((s) => s.sceneQuality);
  const webgl = useSyncExternalStore(noop, hasWebGL, () => false);
  const [visible, setVisible] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), {
      rootMargin: "80px",
    });
    io.observe(el);
    const onVis = () => setTabVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const use3d = webgl && quality !== "off" && !reduce;
  return {
    ref,
    use3d,
    running: use3d && visible && tabVisible,
    quality,
    profile: qualityProfile(quality),
    reduce: Boolean(reduce),
  };
}
