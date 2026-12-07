import { BRAND } from "@/lib/config/site";
import { cn } from "@/lib/utils/cn";

/**
 * The LLMCostLens mark: a lens reticle over three rising token bars, on an ink tile. Lime is a
 * fill only; the tile stays ink in both themes so the mark reads the same everywhere.
 */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false">
      <rect width="40" height="40" rx="3" fill="#0b0d10" />
      <rect x="8" y="22" width="5" height="10" fill="#c6f432" />
      <rect x="15.5" y="16" width="5" height="16" fill="#c6f432" />
      <rect x="23" y="10" width="5" height="22" fill="#c6f432" />
      <circle cx="25.5" cy="14.5" r="8" fill="none" stroke="#38d6f5" strokeWidth="2" />
      <path d="M31.2 20.2 35 24" stroke="#38d6f5" strokeWidth="2.5" strokeLinecap="square" />
      <path d="M4 4h5M4 4v5M36 36h-5M36 36v-5" stroke="#e8eaed" strokeWidth="1.2" />
    </svg>
  );
}

export function Logo({
  compact = false,
  textClassName,
}: {
  compact?: boolean;
  /** Extra classes for the wordmark (e.g. hide it on the narrowest screens). */
  textClassName?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <span
          className={cn(
            "font-display text-[18px] font-semibold tracking-[-0.02em] text-ink",
            textClassName,
          )}
        >
          LLMCost<span className="text-accent-text">Lens</span>
          <span className="sr-only"> ({BRAND.tagline})</span>
        </span>
      )}
    </span>
  );
}
