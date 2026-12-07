"use client";

import Link from "next/link";

import { Sparkline } from "@/components/charts/LineChart";
import { CompanyBadge } from "@/components/ui/CompanyBadge";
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
      {/* Below 360px cells get tighter padding so Linux and Android fonts still fit at 320px. */}
      <table className="data-table max-[359px]:[&_td]:px-1.5 max-[359px]:[&_th]:px-1.5">
        <thead>
          <tr>
            <th scope="col" className="n max-md:pl-1">
              #
            </th>
            <th scope="col" className="max-md:hidden">
              Δ
            </th>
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
            <th scope="col" className="max-md:hidden">
              30 days
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="n max-md:pl-1">
                {r.rank}
                {/* Phones and small tablets: the rank change sits under the rank instead of in its own column. */}
                <span className="block text-xs md:hidden">
                  <RankDelta delta={r.delta} />
                </span>
              </td>
              <td className="font-mono text-xs max-md:hidden">
                <RankDelta delta={r.delta} />
              </td>
              <td>
                {/* Phones hide the Company column, so the badge sits with the model name. */}
                <CompanyBadge companyId={r.companyId} size={16} className="mr-1.5 sm:hidden" />
                <Link
                  href={`/models?m=${encodeURIComponent(r.key)}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {r.name}
                </Link>
                <StatusBadge
                  status={statuses?.get(r.key)}
                  quiet
                  className="ml-2 align-middle max-md:mt-1 max-md:ml-0 max-md:flex max-md:w-fit max-md:whitespace-normal"
                />
                {/* Phones and small tablets: the 30-day trend sits under the model name so the table fits the screen. */}
                <Sparkline
                  values={r.spark}
                  color={companyColor(r.companyId)}
                  width={64}
                  height={18}
                  className="mt-1 md:hidden"
                />
              </td>
              <td className="max-sm:hidden">
                <span className="inline-flex items-center gap-1.5">
                  <CompanyBadge companyId={r.companyId} />
                  {r.company}
                </span>
              </td>
              <td className="n max-[359px]:text-xs">{compact(r.tokens)}</td>
              <td className="n max-[359px]:text-xs">{pct(r.share)}</td>
              <td className="max-md:hidden">
                <Sparkline values={r.spark} color={companyColor(r.companyId)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
