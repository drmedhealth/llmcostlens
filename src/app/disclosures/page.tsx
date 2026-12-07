import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { DisclosuresView } from "@/features/disclosures/DisclosuresView";

export const metadata: Metadata = {
  title: "Official disclosures",
  description:
    "Token volumes AI companies have stated publicly, each with its scope and source. Verified entries only.",
  alternates: { canonical: "/disclosures" },
};

export default function DisclosuresPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Disclosures"
        title="What the companies say"
        lead="Public statements of token volume, each with its source and a scope label. Only verified entries are shown, and they are never mixed into the OpenRouter numbers."
      />
      <DisclosuresView />
    </PageShell>
  );
}
