import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { LifecycleView } from "@/features/lifecycle/LifecycleView";

export const metadata: Metadata = {
  title: "Model lifecycle",
  description:
    "New, rising, sunsetting and retired AI models on OpenRouter, with a launch-to-retirement timeline per company. Statuses are recomputed on every refresh.",
  alternates: { canonical: "/lifecycle" },
};

export default function LifecyclePage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Lifecycle"
        title="Arrivals, risers and retirements"
        lead="Every model gets a status from tested rules: New, Rising, Sunsetting, Retired or Stable. No model list is hard-coded, so a launch appears here on the next refresh."
      />
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-72" />
          </div>
        }
      >
        <LifecycleView />
      </Suspense>
    </PageShell>
  );
}
