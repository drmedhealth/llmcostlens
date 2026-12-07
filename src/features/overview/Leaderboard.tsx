"use client";

import Link from "next/link";

import { Sparkline } from "@/components/charts/LineChart";
import { compact, pct } from "@/lib/analytics/format";
import { companyColor } from "@/lib/viz/palette";

import type { LeaderRow } from "@/features/dashboard/derive";
import { StatusBadge } from "@/features/lifecycle/StatusBadge";
import type { ModelStatus } from "@/lib/analytics/lifecycle";

export function RankDelta({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="chip px-1.5! py-0! text-[10px]">NEW</span>;
  if (delta === 0)
    return (
      <span className="text-muted" aria-label="no change">
        =
      </span>
    );
  const up = delta > 0;
  return (
    <span
      className={up ? "text-ok" : "text-danger"}
      aria-label={`${up ? "up" : "down"} ${Math.abs(delta)}`}
    >
      <span aria-hidden>{up ? "▲" : "▼"}</span>
      {Math.abs(delta)}
    </span>
  );
}

/** Top models in the window with sparkline (last 30 days) and rank change vs the previous window. */
export function Leaderboard({
  rows,
  statuses,
}: {
  rows: readonly LeaderRow[];
  /** Lifecycle status by model key; Stable is not shown, other statuses get an icon + text badge. */
  statuses?: ReadonlyMap<string, ModelStatus>;
}) {
  return (
    <div className="overflow-x-auto" data-testid="leaderboard">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col" className="n">
              #
            </th>
            <th scope="col">Δ</th>
            <th scope="col">Model</th>
            <th scope="col" className="max-sm:hidden">
              Company
            </th>
            <th scope="col" className="n">
              Tokens
            </th>
            <th scope="col" className="n">
              Share
            </th>
            <th scope="col">30 days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="n">{r.rank}</td>
              <td className="font-mono text-xs">
                <RankDelta delta={r.delta} />
              </td>
              <td>
                <Link
                  href={`/models?m=${encodeURIComponent(r.key)}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {r.name}
                </Link>
                <StatusBadge status={statuses?.get(r.key)} quiet className="ml-2 align-middle" />
              </td>
              <td className="max-sm:hidden">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="inline-block size-2.5"
                    style={{ backgroundColor: companyColor(r.companyId) }}
                  />
                  {r.company}
                </span>
              </td>
              <td className="n">{compact(r.tokens)}</td>
              <td className="n">{pct(r.share)}</td>
              <td>
                <Sparkline values={r.spark} color={companyColor(r.companyId)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
