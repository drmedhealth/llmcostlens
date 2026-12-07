import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { InsightsView } from "@/features/insights/InsightsView";

export const metadata: Metadata = {
  title: "Insights",
  description:
    "Anomalies, changepoints, growth decomposition, launch cohorts and market concentration in AI token usage on OpenRouter, all computed deterministically in your browser.",
  alternates: { canonical: "/insights" },
};

export default function InsightsPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Insights"
        title="What the series are doing"
        lead="Robust anomaly detection, changepoints, where growth came from, how each launch cohort holds up and how concentrated the market is. Every method is on the methodology page."
      />
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-72" />
          </div>
        }
      >
        <InsightsView />
      </Suspense>
    </PageShell>
  );
}
