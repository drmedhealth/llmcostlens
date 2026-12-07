import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { CostView } from "@/features/cost/CostView";

export const metadata: Metadata = {
  title: "Cost",
  description:
    "Estimated spend at list price by model and company, price against volume, and prices per million tokens.",
  alternates: { canonical: "/cost" },
};

export default function CostPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Cost"
        title="What the tokens would cost at list price"
        lead="Rankings give total tokens only. Spend is an estimate: tokens times a blended price p × prompt + (1 − p) × completion, with p under your control."
      />
      <CostView />
    </PageShell>
  );
}
