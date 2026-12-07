import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { SourcesView } from "@/features/sources/SourcesView";

export const metadata: Metadata = {
  title: "Sources: OpenRouter vs Vercel",
  description:
    "Company token share on OpenRouter and on Vercel AI Gateway side by side, with the gap in points, daily rank agreement (Spearman's rho) and Vercel's spend share against token share.",
  alternates: { canonical: "/sources" },
};

export default function SourcesPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Sources"
        title="Two marketplaces, side by side"
        lead="OpenRouter's rankings and Vercel AI Gateway's open leaderboard data (both CC BY 4.0), mapped onto the same companies. Where they agree, and where their customers differ."
      />
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-72" />
          </div>
        }
      >
        <SourcesView />
      </Suspense>
    </PageShell>
  );
}
