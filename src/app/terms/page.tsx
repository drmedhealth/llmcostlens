import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { SITE } from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "Terms of use for LLMCostLens: open source, provided as is, data licences and estimates.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Terms"
        title="Terms of use"
        lead="Plain terms for a free, open-source tool. Last updated 6 December 2026."
      />
      <div className="container-page py-14">
        <article className="prose-page">
          <h2>Licence</h2>
          <p>
            The {SITE.name} source code is released under the MIT licence. You may use, copy, modify
            and distribute it under that licence.
          </p>

          <h2>Data and attribution</h2>
          <p>
            Rankings data comes from OpenRouter (openrouter.ai/rankings) under the Creative Commons
            Attribution 4.0 licence (CC BY 4.0). Every chart, table and export carries the
            attribution and the data&rsquo;s as-of date; keep it when you reuse them. Model names
            and list prices come from OpenRouter&rsquo;s public models list. Official disclosures
            link to their original sources.
          </p>

          <h2>Estimates, not facts about any company</h2>
          <ul>
            <li>
              Token counts describe one marketplace. They are not any company&rsquo;s total usage.
            </li>
            <li>
              Spend figures are estimates at list price with an assumed prompt/completion split.
              They ignore caching, discounts, free tiers and BYOK traffic.
            </li>
            <li>Trend lines are naive extrapolations, not predictions.</li>
            <li>AI-written narration can be wrong. Check it against the numbers shown.</li>
          </ul>

          <h2>Your keys and providers</h2>
          <p>
            You are responsible for your API keys and for what your providers charge. Requests go
            from your browser straight to them under their own terms.
          </p>

          <h2>No warranty</h2>
          <p>
            {SITE.name} is provided &ldquo;as is&rdquo;, without warranty of any kind. Do not rely
            on it for financial, investment or purchasing decisions without checking the underlying
            sources.
          </p>
        </article>
      </div>
    </PageShell>
  );
}
