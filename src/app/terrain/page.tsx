import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { TerrainView } from "@/features/three/TerrainView";

export const metadata: Metadata = {
  title: "Terrain",
  description:
    "Explore daily tokens per model in 3D: a bar terrain, a smooth surface and a company galaxy, each with a flat, accessible alternative.",
  alternates: { canonical: "/terrain" },
};

export default function TerrainPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Terrain"
        title="The token landscape"
        lead="Every top model, every day, three ways: a field of bars, a smooth surface you can scrub through time, and a galaxy where companies are stars and models orbit them. Orbit with the mouse or keyboard, take the launch-events tour, or switch to the heatmap and table for the same numbers."
      />
      {/* The mode lives in ?mode= (useSearchParams needs a Suspense boundary in a static export). */}
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-[560px]" />
          </div>
        }
      >
        <TerrainView />
      </Suspense>
    </PageShell>
  );
}
