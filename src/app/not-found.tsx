import Link from "next/link";

import { PageShell } from "@/components/layout/PageShell";

export default function NotFound() {
  return (
    <PageShell>
      <section className="relative overflow-hidden">
        <div aria-hidden className="grid-layer absolute inset-0 text-grid" />
        <div className="container-page relative flex flex-col items-center py-24 text-center sm:py-32">
          <p className="num text-7xl font-semibold text-ink sm:text-8xl">
            4<span className="bg-accent px-2 text-accent-ink">0</span>4
          </p>
          <h1 className="mt-6 text-3xl sm:text-4xl">No signal at this address</h1>
          <p className="mt-3 max-w-md text-muted">
            This page is not in the index. It may have moved, or the link has a typo.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/" className="btn-accent">
              Back to the overview
            </Link>
            <Link href="/models" className="btn-outline">
              Explore models
            </Link>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
