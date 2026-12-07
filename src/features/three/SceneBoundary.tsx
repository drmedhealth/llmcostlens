"use client";

import { Component, type ReactNode } from "react";

/**
 * Catches a WebGL failure while creating or rendering a scene (driver crash, context refused)
 * and shows the 2D fallback instead of breaking the page.
 */
export class SceneBoundary extends Component<
  { fallback: ReactNode; onError?: () => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.warn("3D scene failed, showing the 2D view instead.", error);
    this.props.onError?.();
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
