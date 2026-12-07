import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { ModelsView } from "@/features/models/ModelsView";

export const metadata: Metadata = {
  title: "Models",
  description:
    "Every model on OpenRouter ranked by daily tokens: rank changes, bar race, trends and list prices.",
  alternates: { canonical: "/models" },
};

export default function ModelsPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Models"
        title="Which models carry the tokens"
        lead="Ranks, momentum and list prices for every model in OpenRouter's daily top 50. Pick one for its trend line, lifecycle and a clearly labelled trend extrapolation."
      />
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-72" />
          </div>
        }
      >
        <ModelsView />
      </Suspense>
    </PageShell>
  );
}
