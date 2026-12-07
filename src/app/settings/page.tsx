import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { SettingsView } from "@/features/settings/SettingsView";

export const metadata: Metadata = {
  title: "Settings",
  description: "Live data, AI provider, encrypted keys on this device, and preferences.",
  alternates: { canonical: "/settings" },
};

export default function SettingsPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Settings"
        title="Bring your own key"
        lead="Add an OpenRouter key for live data, and optionally an AI provider for the analyst. Keys are encrypted on this device and sent only to their own provider. Every chart works without a key."
      />
      <SettingsView />
    </PageShell>
  );
}
