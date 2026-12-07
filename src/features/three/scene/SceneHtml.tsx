"use client";

import { Html } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import type { ComponentProps } from "react";

/**
 * drei <Html> that mounts only once the canvas event source is connected.
 *
 * drei appends each label to `events.connected || gl.domElement.parentNode`. R3F connects the
 * event source in an effect after the first render, so a label mounted before that is re-rooted
 * into a new container: drei unmounts the old React root (deferred, because it happens during a
 * commit) and creates a new one on the same element. The deferred unmount can then empty the
 * element after the new root has rendered, leaving a label that never appears (seen on the
 * galaxy's centre star). Waiting for `events.connected` gives every label one stable target.
 */
export function SceneHtml(props: ComponentProps<typeof Html>) {
  const connected = useThree((s) => s.events.connected);
  if (!connected) return null;
  return <Html {...props} />;
}
