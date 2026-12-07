"use client";

import { RefreshCw } from "lucide-react";

import { Notice } from "@/components/ui/Notice";
import { useDataStore } from "@/stores/dataStore";

/** Shown wherever prices are needed and OpenRouter's catalogue lookup failed or is pending. */
export function PricingStatus() {
  const status = useDataStore((s) => s.modelsStatus);
  const retry = useDataStore((s) => s.retryModels);
  if (status === "ready") return null;
  if (status === "loading") {
    return (
      <p className="font-mono text-xs text-muted" role="status">
        Looking up list prices from OpenRouter…
      </p>
    );
  }
  return (
    <Notice tone="warn" title="Pricing unavailable" role="alert">
      <p>
        List prices are looked up live from OpenRouter&rsquo;s public models API and that lookup
        failed. Token charts still work; spend estimates need prices.
      </p>
      <button
        type="button"
        className="btn-outline mt-2 btn-sm"
        onClick={() => retry?.()}
        data-testid="pricing-retry"
      >
        <RefreshCw aria-hidden className="size-3.5" /> Retry
      </button>
    </Notice>
  );
}
