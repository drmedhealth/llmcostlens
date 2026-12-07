import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { AnalystView } from "@/features/analyst/AnalystView";

export const metadata: Metadata = {
  title: "Analyst",
  description:
    "Ask questions about AI token usage. Numbers are computed in code; your own AI key only narrates them.",
  alternates: { canonical: "/analyst" },
};

export default function AnalystPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Analyst"
        title="Ask the numbers"
        lead="A summary is computed in code from the data you are looking at. With your own key, an AI model turns it into plain language and answers follow-up questions, streaming into the page."
      />
      <AnalystView />
    </PageShell>
  );
}
