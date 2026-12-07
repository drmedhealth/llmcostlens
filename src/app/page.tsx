import { PageShell } from "@/components/layout/PageShell";
import { OverviewView } from "@/features/overview/OverviewView";

export default function HomePage() {
  return (
    <PageShell>
      <OverviewView />
    </PageShell>
  );
}
