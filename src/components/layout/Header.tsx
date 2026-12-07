"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Heart, Menu, Settings, Star, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { Logo } from "@/components/brand/Logo";
import { DataStatusBadge } from "@/features/data/DataStatusBadge";
import { NAV } from "@/lib/config/routes";
import { SITE } from "@/lib/config/site";
import { cn } from "@/lib/utils/cn";
import { useDataStore } from "@/stores/dataStore";

import { GithubMark } from "./GithubMark";
import { ThemeToggle } from "./ThemeToggle";

// Nav links do not prefetch: on a static host each prefetch is a HEAD plus two .txt requests per
// link on every page (about 45 requests a page); pages still load fast on click.
const PRIMARY = NAV.filter((item) => item.primary);
const MORE = NAV.filter((item) => !item.primary);

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** 32px square controls (WCAG 2.5.8 asks for at least 24px). */
const SHAPE =
  "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-sm border no-underline transition hover:border-ink";
const CONTROL = cn(SHAPE, "border-line bg-surface text-ink");
/** Support and Star: icon-only below sm, icon + word from sm. */
const LABELLED = cn(CONTROL, "text-xs leading-none font-semibold sm:px-2.5");

/**
 * Closes a disclosure on Escape (focus returns to its button) and on a pointer press or focus
 * move outside `root`.
 */
function useDismiss(
  open: boolean,
  close: (restoreFocus: boolean) => void,
  root: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    const onOutside = (event: Event) => {
      const el = root.current;
      if (el && event.target instanceof Node && !el.contains(event.target)) close(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [open, close, root]);
}

/**
 * Desktop "More" disclosure (not an ARIA menu): a button with aria-expanded controlling a list
 * of links. Tab moves through the links; arrow keys, Home and End move too; Esc closes.
 */
function MoreMenu({ pathname }: { pathname: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const activeInMore = MORE.some((item) => isActive(pathname, item.href));
  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) button.current?.focus();
  }, []);
  useDismiss(open, close, root);

  const links = () => Array.from(list.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
  const focusLink = (index: number) => {
    const all = links();
    all[(index + all.length) % all.length]?.focus();
  };
  const onButtonKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const last = event.key === "ArrowUp";
    setOpen(true);
    requestAnimationFrame(() => focusLink(last ? -1 : 0));
  };
  const onLinkKey = (event: KeyboardEvent<HTMLAnchorElement>) => {
    const all = links();
    const at = all.findIndex((a) => a === document.activeElement);
    const moves: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: all.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    focusLink(next);
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-more`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKey}
        data-testid="nav-more"
        className={cn(
          "relative flex items-center gap-1 px-2.5 py-4 font-mono text-[12px] tracking-wide transition-colors",
          activeInMore || open ? "text-ink" : "text-muted hover:text-ink",
        )}
      >
        More
        {activeInMore && <span className="sr-only">(includes the current page)</span>}
        <ChevronDown
          aria-hidden
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
        />
        {activeInMore && (
          <span aria-hidden className="absolute inset-x-2 -bottom-px h-[3px] bg-accent" />
        )}
      </button>
      <ul
        ref={list}
        id={`${id}-more`}
        hidden={!open}
        className="absolute top-full left-0 z-50 mt-px min-w-48 rounded-sm border border-line bg-surface py-1"
      >
        {MORE.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              prefetch={false}
              onClick={() => setOpen(false)}
              onKeyDown={onLinkKey}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className="block px-3 py-2 font-mono text-[13px] text-ink no-underline hover:bg-surface-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Header() {
  const pathname = usePathname();
  // The live badge is always shown; below sm it takes the wordmark's room.
  const live = useDataStore((s) => s.source === "live");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) menuButton.current?.focus();
  }, []);
  useDismiss(open, close, root);

  return (
    <header ref={root} className="no-print sticky top-0 z-40 border-b border-line/40 bg-canvas">
      <div className="container-page flex h-14 items-center gap-1.5 sm:gap-2">
        <Link
          href="/"
          className="mr-auto shrink-0 rounded-xs no-underline xl:mr-3"
          aria-label={`${SITE.name} home`}
          onClick={() => setOpen(false)}
        >
          <Logo
            textClassName={
              live ? "hidden sm:inline" : "hidden min-[380px]:inline max-sm:text-[16px]"
            }
          />
        </Link>

        <nav aria-label="Main" className="mr-auto hidden xl:block">
          <ul className="flex items-center">
            {PRIMARY.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative block px-2.5 py-4 font-mono text-[12px] tracking-wide no-underline transition-colors",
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
            <li>
              <MoreMenu pathname={pathname} />
            </li>
          </ul>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <DataStatusBadge />
          {/* House rule: Support and Star are visible at every width. */}
          <Link
            href="/support"
            data-testid="header-support"
            aria-label="Support LLMCostLens"
            className={LABELLED}
          >
            <Heart aria-hidden className="size-4 text-flare sm:size-3.5" />
            <span aria-hidden className="hidden sm:inline">
              Support
            </span>
          </Link>
          <a
            href={SITE.repoUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="header-star"
            aria-label="Star on GitHub (opens in a new tab)"
            className={LABELLED}
          >
            <Star aria-hidden className="size-4 sm:size-3.5" />
            <span aria-hidden className="hidden sm:inline">
              Star
            </span>
          </a>
          <Link
            href="/settings"
            aria-label="Settings"
            className={
              isActive(pathname, "/settings")
                ? cn(SHAPE, "border-ink bg-accent text-accent-ink")
                : CONTROL
            }
          >
            <Settings aria-hidden className="size-4" />
          </Link>
          <ThemeToggle />
          <button
            ref={menuButton}
            type="button"
            className={cn(CONTROL, "xl:hidden")}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            data-testid="menu-toggle"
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
            aria-label="All pages"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-line/40 bg-surface xl:hidden"
          >
            <ul className="container-page grid gap-px py-2 sm:grid-cols-2">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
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
