"use client";

import Link from "next/link";

import { formatAsOf } from "@/lib/data/citation";
import { useDataStore } from "@/stores/dataStore";

/**
 * Header badge: pulsing "LIVE" with a key, else "Snapshot" / "Sample". The "as of" date shows
 * from 2xl; narrower, it stays in the title and in screen-reader text.
 */
export function DataStatusBadge() {
  const source = useDataStore((s) => s.source);
  const meta = useDataStore((s) => s.meta);
  const live = useDataStore((s) => s.live);
  const wanted = useDataStore((s) => s.wanted);
  // Pages without data never load the snapshot, so there is no date to show.
  if (!meta && !wanted) return null;
  if (!meta) return <span className="skeleton hidden h-6 w-36 sm:block" aria-hidden />;
  const asOf = formatAsOf(meta.as_of);
  if (source === "live") {
    const paused =
      live.status === "paused-hidden" || live.status === "budget" || live.status === "manual";
    return (
      <Link
        href="/settings#live"
        data-testid="live-badge"
        className="inline-flex items-center gap-2 rounded-xs border border-ink bg-accent px-2 py-1 font-mono text-[11px] font-semibold whitespace-nowrap text-accent-ink no-underline"
        title={`${paused ? "Live data (auto-refresh paused)" : "Live data from the OpenRouter Data API"}, as of ${asOf}`}
      >
        <span aria-hidden className="relative inline-flex size-2">
          {!paused && (
            <span className="absolute inset-0 rounded-full bg-accent-ink motion-safe:animate-pulse-dot" />
          )}
          <span className="relative inline-flex size-2 rounded-full bg-accent-ink" />
        </span>
        LIVE<span className="sr-only 2xl:not-sr-only"> · as of {asOf}</span>
      </Link>
    );
  }
  return (
    <Link
      href="/settings#live"
      data-testid="snapshot-badge"
      className="hidden items-center gap-2 rounded-xs border border-line/60 px-2 py-1 font-mono text-[11px] whitespace-nowrap text-muted no-underline hover:border-ink sm:inline-flex"
      title={`Daily snapshot as of ${asOf.slice(0, 10)}. Add an OpenRouter key in Settings for live data.`}
    >
      <span aria-hidden className="inline-block size-2 border border-muted" />
      {meta.sample ? "Sample" : "Snapshot"}
      <span className="sr-only 2xl:not-sr-only"> · as of {asOf.slice(0, 10)}</span>
    </Link>
  );
}
