import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { TerrainView } from "@/features/three/TerrainView";

export const metadata: Metadata = {
  title: "Terrain",
  description: "An explorable 3D terrain of daily tokens per model, with a heatmap alternative.",
  alternates: { canonical: "/terrain" },
};

export default function TerrainPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Terrain"
        title="The token landscape"
        lead="Every top model, every day, as a field of bars. Orbit it with the mouse or keyboard, scrub through time and filter companies. Prefer flat? The heatmap shows the same grid."
      />
      <TerrainView />
    </PageShell>
  );
}
