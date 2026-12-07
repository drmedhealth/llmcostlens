"use client";

import Link from "next/link";

import { compact, signedPct } from "@/lib/analytics/format";
import { companyColor } from "@/lib/viz/palette";

import type { Star } from "./galaxy";

/** Rows for the galaxy's table view and CSV export. */
export function galaxyTable(stars: readonly Star[]) {
  return {
    columns: [
      { key: "company", label: "Company (star)" },
      { key: "rank", label: "Orbit (rank in company)", numeric: true },
      { key: "model", label: "Model (planet)" },
      { key: "tokens", label: "Tokens in window", numeric: true },
      { key: "growth", label: "7-day growth", numeric: true },
      { key: "isNew", label: "New model" },
    ],
    rows: stars.flatMap((s) =>
      s.planets.map((p) => ({
        company: s.company,
        rank: p.rank,
        model: p.label,
        tokens: p.tokens,
        growth: p.growth === null ? (p.isNew ? "new" : "–") : signedPct(p.growth),
        isNew: p.isNew ? "yes" : "no",
      })),
    ),
  };
}

/**
 * The galaxy without WebGL: one block per company, models in orbit order. Same encodings in
 * words and numbers (tokens, 7-day growth, new), each model linking to its page.
 */
export function GalaxyTable({ stars }: { stars: readonly Star[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="galaxy-2d">
      {stars.map((s) => (
        <section
          key={s.companyId}
          aria-label={`${s.company}: ${compact(s.tokens)} tokens`}
          className="rounded-xs border border-line/30 p-3"
        >
          <h3 className="mb-2 flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className="inline-block size-3 rounded-full"
              style={{ backgroundColor: companyColor(s.companyId) }}
            />
            {s.company}
            <span className="num ml-auto text-xs font-normal text-muted">{compact(s.tokens)}</span>
          </h3>
          <ol className="space-y-1 text-sm">
            {s.planets.map((p) => (
              <li key={p.key} className="flex items-baseline gap-2">
                <span className="num w-4 text-right text-xs text-muted">{p.rank}</span>
                <Link
                  href={`/models?m=${encodeURIComponent(p.key)}`}
                  className="min-w-0 truncate text-ink hover:underline"
                >
                  {p.label}
                </Link>
                {p.isNew && <span className="chip px-1.5! py-0! text-[10px]">NEW</span>}
                <span className="num ml-auto text-xs text-muted">{compact(p.tokens)}</span>
                <span
                  className={`num w-14 text-right text-xs ${
                    p.growth === null ? "text-muted" : p.growth >= 0 ? "text-ok" : "text-danger"
                  }`}
                >
                  {p.growth === null ? "–" : signedPct(p.growth, 0)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
