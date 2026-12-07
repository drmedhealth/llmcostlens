"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { useDataStore } from "@/stores/dataStore";

/** Unmissable whenever the shipped rankings are synthetic (meta.sample). */
export function SampleBanner() {
  const sample = useDataStore((s) => s.meta?.sample === true && s.source === "snapshot");
  if (!sample) return null;
  return (
    <div
      role="status"
      data-testid="sample-banner"
      className="border-b-2 border-ink bg-flare-fill text-accent-ink"
    >
      <div className="container-page flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
        <span className="inline-flex items-center gap-2 font-mono font-semibold tracking-wide uppercase">
          <TriangleAlert aria-hidden className="size-4" /> Sample data, not real usage
        </span>
        <span>
          Token counts on this deployment are synthetic until the first real snapshot is published.
          Model names and list prices are looked up live from OpenRouter.{" "}
          <Link href="/settings#live" className="font-semibold text-accent-ink underline">
            Add an OpenRouter key for live data
          </Link>
          .
        </span>
      </div>
    </div>
  );
}
