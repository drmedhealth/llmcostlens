import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { TasksView } from "@/features/tasks/TasksView";

export const metadata: Metadata = {
  title: "Top models by task",
  description:
    "Which AI models lead each task (code generation, debugging, extraction, writing and more), from OpenRouter's open task classifications over the last 7 days (CC BY 4.0).",
  alternates: { canonical: "/tasks" },
};

export default function TasksPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Tasks"
        title="Top models by task"
        lead="What people use AI models for on OpenRouter, and which model leads each task. Built from OpenRouter's open task classifications: shares of the last 7 days of sampled traffic, refreshed daily."
      />
      <TasksView />
    </PageShell>
  );
}
