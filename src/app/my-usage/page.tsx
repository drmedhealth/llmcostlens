import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { UsageView } from "@/features/usage/UsageView";

export const metadata: Metadata = {
  title: "Track your AI usage and cut costs",
  description:
    "Free and private: upload your OpenRouter, OpenAI or Anthropic usage export and see spend by model, spend over time, cheaper models to test and other ways to save. Your file never leaves your browser.",
  alternates: { canonical: "/my-usage" },
};

export default function MyUsagePage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="My usage"
        title="Your AI spend, and where to save"
        lead="Upload a usage export from OpenRouter, OpenAI or Anthropic. See what you spend on each model and get cheaper models to test, all inside your browser. Free, open source, nothing uploaded."
      />
      <UsageView />
    </PageShell>
  );
}
