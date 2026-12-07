import type { ReactNode } from "react";

import { PageEnter } from "@/components/motion/Motion";
import { SampleBanner } from "@/features/data/SampleBanner";

import { Footer } from "./Footer";
import { Header } from "./Header";

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="no-print sr-only z-50 bg-accent px-4 py-2 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Header />
      <SampleBanner />
      <main id="main" tabIndex={-1} className="outline-none">
        <PageEnter>{children}</PageEnter>
      </main>
      <Footer />
    </>
  );
}

/** Standard header block for content pages. */
export function PageHeader({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden border-b border-line/40">
      <div aria-hidden className="grid-layer absolute inset-0 text-grid" />
      <div className="container-page relative py-10 sm:py-14">
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1 className="mt-3 max-w-4xl text-3xl text-balance sm:text-[2.6rem]">{title}</h1>
        {lead && <p className="section-sub text-base">{lead}</p>}
        {children}
      </div>
    </section>
  );
}
