import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { CompaniesView } from "@/features/companies/CompaniesView";

export const metadata: Metadata = {
  title: "Companies",
  description:
    "Token share by AI company on OpenRouter: treemap, model families over time, small multiples and market concentration (HHI).",
  alternates: { canonical: "/companies" },
};

export default function CompaniesPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Companies"
        title="Who supplies the tokens"
        lead="Anthropic, OpenAI, Google, xAI, DeepSeek, Qwen and the rest, compared on the same marketplace. Concentration is measured with the Herfindahl-Hirschman Index."
      />
      <Suspense
        fallback={
          <div className="container-page py-8">
            <div className="skeleton h-72" />
          </div>
        }
      >
        <CompaniesView />
      </Suspense>
    </PageShell>
  );
}
