"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Heart, Menu, Settings, Star, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Logo } from "@/components/brand/Logo";
import { DataStatusBadge } from "@/features/data/DataStatusBadge";
import { NAV } from "@/lib/config/routes";
import { SITE } from "@/lib/config/site";
import { cn } from "@/lib/utils/cn";

import { GithubMark } from "./GithubMark";
import { ThemeToggle } from "./ThemeToggle";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="no-print sticky top-0 z-40 border-b border-line/40 bg-canvas">
      <div className="container-page flex h-14 items-center gap-3">
        <Link
          href="/"
          className="mr-auto rounded-xs no-underline xl:mr-2 2xl:mr-4"
          aria-label={`${SITE.name} home`}
          onClick={() => setOpen(false)}
        >
          <Logo />
        </Link>

        <nav aria-label="Main" className="mr-auto hidden xl:block">
          <ul className="flex items-center">
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative block px-1.5 py-4 font-mono text-[12px] tracking-wide no-underline transition-colors 2xl:px-2.5 2xl:text-[12.5px]",
                      active ? "text-ink" : "text-muted hover:text-ink",
                    )}
                  >
                    {item.label}
                    {active && (
                      <motion.span
                        layoutId="nav-marker"
                        className="absolute inset-x-2 -bottom-px h-[3px] bg-accent"
                        transition={{ type: "spring", stiffness: 460, damping: 36 }}
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <DataStatusBadge />
          <Link href="/support" className="btn-outline hidden btn-sm sm:inline-flex">
            <Heart aria-hidden className="size-3.5 text-flare" />
            <span className="xl:sr-only 2xl:not-sr-only">Support</span>
          </Link>
          <a
            href={SITE.repoUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-outline hidden btn-sm md:inline-flex xl:hidden 2xl:inline-flex"
          >
            <GithubMark />
            <Star aria-hidden className="size-3.5" />
            Star
            <span className="sr-only">on GitHub (opens in a new tab)</span>
          </a>
          <Link
            href="/settings"
            aria-label="Settings"
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-sm border text-ink no-underline transition hover:border-ink",
              isActive(pathname, "/settings")
                ? "border-ink bg-accent text-accent-ink"
                : "border-line/60",
            )}
          >
            <Settings aria-hidden className="size-4" />
          </Link>
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded-sm border border-line/60 xl:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X aria-hidden className="size-4" /> : <Menu aria-hidden className="size-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-nav"
            aria-label="Mobile"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="border-t border-line/40 bg-surface xl:hidden"
          >
            <ul className="container-page grid gap-px py-2 sm:grid-cols-2">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    className="block px-3 py-2.5 font-mono text-sm text-ink no-underline hover:bg-surface-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li className="mt-2 flex flex-wrap gap-2 px-1 pb-2 sm:col-span-2">
                <Link href="/support" onClick={() => setOpen(false)} className="btn-outline btn-sm">
                  <Heart aria-hidden className="size-3.5 text-flare" /> Support
                </Link>
                <a
                  href={SITE.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-outline btn-sm"
                >
                  <GithubMark /> Star on GitHub
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
