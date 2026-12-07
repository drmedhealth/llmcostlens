import { Heart, Star } from "lucide-react";
import Link from "next/link";

import { LogoMark } from "@/components/brand/Logo";
import { SCOPE_NOTE, SITE } from "@/lib/config/site";

import { GithubMark } from "./GithubMark";

const external = { target: "_blank", rel: "noreferrer" } as const;
const link = "text-muted no-underline hover:text-ink";

export function Footer() {
  return (
    <footer className="no-print relative mt-20 border-t border-line/40 bg-surface">
      <div aria-hidden className="dot-layer absolute inset-0 text-grid" />
      <div className="container-page relative grid gap-10 py-12 md:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <LogoMark className="size-9" />
            <span className="font-display text-lg font-semibold">
              LLMCost<span className="text-accent-text">Lens</span>
            </span>
          </div>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted">
            Open, browser-only analytics of AI token usage by company and model. No accounts, no
            analytics, no server: data comes from OpenRouter&apos;s open rankings dataset (CC BY
            4.0) and every number is computed in your browser.
          </p>
          <p className="mt-3 max-w-lg font-mono text-xs leading-relaxed text-muted">
            {SCOPE_NOTE} Not affiliated with OpenRouter or any AI company. Names are used only to
            identify models.
          </p>
        </div>

        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 font-mono text-[13px]">
            <li>
              <a
                href={SITE.repoUrl}
                {...external}
                className={`inline-flex items-center gap-2 ${link}`}
              >
                <GithubMark /> GitHub
              </a>
            </li>
            <li>
              <a
                href={SITE.repoUrl}
                {...external}
                className={`inline-flex items-center gap-2 ${link}`}
              >
                <Star aria-hidden className="size-3.5" /> Star on GitHub
              </a>
            </li>
            <li>
              <a href={SITE.newIssueUrl} {...external} className={link}>
                Report an issue
              </a>
            </li>
            <li>
              <Link href="/methodology" className={link}>
                Methodology
              </Link>
            </li>
            <li>
              <Link href="/privacy" className={link}>
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/terms" className={link}>
                Terms
              </Link>
            </li>
            <li>
              <Link href="/support" className={`inline-flex items-center gap-2 ${link}`}>
                <Heart aria-hidden className="size-3.5" /> Support
              </Link>
            </li>
            <li>
              <Link href="/disclosures" className={link}>
                Disclosures
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="relative border-t border-line/30">
        <p className="container-page py-4 text-sm text-muted">
          Developed by <span className="font-semibold text-ink">{SITE.developer}</span> · Open
          source · MIT
        </p>
      </div>
    </footer>
  );
}
