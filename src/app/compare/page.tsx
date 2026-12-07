import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { CompareView } from "@/features/compare/CompareView";

export const metadata: Metadata = {
  title: "Compare models",
  description:
    "Head-to-head comparison of two to four AI models on OpenRouter: indexed growth, share, rank trajectories, list prices and weekly growth with a bootstrap band.",
  alternates: { canonical: "/compare" },
};

export default function ComparePage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Compare"
        title="Model against model"
        lead="Pick two to four models. Growth is indexed to each model's launch week, uncertainty comes from a seeded bootstrap, and the verdict is written by code from the numbers."
      />
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-72" />
          </div>
        }
      >
        <CompareView />
      </Suspense>
    </PageShell>
  );
}
