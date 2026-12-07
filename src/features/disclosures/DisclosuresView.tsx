"use client";

import { ExternalLink } from "lucide-react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import {
  DisclosureTimeline,
  markerPath,
  type MarkerShape,
  type TimelineSeries,
} from "@/components/charts/DisclosureTimeline";
import { Notice } from "@/components/ui/Notice";
import { compact, longDate } from "@/lib/analytics/format";
import {
  DISCLOSURES,
  NO_OFFICIAL_TOTALS,
  SCOPE_LABELS,
  disclosureCompanyId,
  estimateEntries,
  isShare,
  officialEntries,
  rateBasis,
  rateSeries,
  tokensPerDay,
  verifiedByCompany,
  type Disclosure,
  type DisclosureScope,
} from "@/lib/data/disclosures";
import { companyColor } from "@/lib/viz/palette";

const PERIOD_LABELS: Record<Disclosure["period"], string> = {
  per_month: "per month",
  per_week: "per week",
  per_day: "per day",
  per_minute: "per minute",
  per_quarter: "per quarter",
  per_year: "per year",
  cumulative: "cumulative",
  share_percent: "share",
};

/** Marker shape per scope (scope is never encoded by colour). */
const SCOPE_SHAPES: Readonly<Record<DisclosureScope, MarkerShape>> = {
  all_surfaces: "circle",
  api_only: "square",
  single_gateway: "triangle",
  unknown: "diamond",
  consumer_app: "cross",
};

const SOURCES_CITE =
  "Sources: each company's own statement, linked per entry below (quotes of 25 words or fewer). Per-day values are normalised by this site.";

function asStatedValue(d: Disclosure): string {
  return isShare(d) ? `${d.value}%` : `${compact(d.value)} ${d.unit}`;
}

function SourceLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Entry({ d }: { d: Disclosure }) {
  const daily = tokensPerDay(d);
  return (
    <li className="panel p-4" data-testid={d.kind === "estimate" ? "estimate" : "disclosure"}>
      <div className="flex flex-wrap items-center gap-2">
        {d.kind === "estimate" && <span className="chip">Analyst estimate</span>}
        <span className="chip">{SCOPE_LABELS[d.scope]}</span>
        <span className="font-mono text-[11px] text-muted">{longDate(d.date)}</span>
      </div>
      <p className="mt-2 font-display text-lg font-semibold text-ink">
        &ldquo;{d.as_stated}&rdquo;
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">As stated</dt>
        <dd className="num">
          {asStatedValue(d)} {PERIOD_LABELS[d.period]}
        </dd>
        {daily != null && (
          <>
            <dt className="text-muted">Per day</dt>
            <dd className="num">
              ≈ {compact(daily)} tokens / day
              {rateBasis(d) === "instant" ? " (a per-minute rate × 1,440; may be a peak)" : ""}
            </dd>
          </>
        )}
        <dt className="text-muted">Who</dt>
        <dd>
          {d.speaker || "–"}
          {d.venue ? `, ${d.venue}` : ""}
        </dd>
      </dl>
      {d.notes && <p className="mt-2 text-sm text-muted">{d.notes}</p>}
      <p className="mt-3 flex flex-wrap gap-3 text-sm">
        <a
          href={d.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 underline"
        >
          Source <ExternalLink aria-hidden className="size-3.5" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {d.secondary_url && (
          <a
            href={d.secondary_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            Second source <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </p>
    </li>
  );
}

function ShapeKey() {
  const scopes: DisclosureScope[] = ["all_surfaces", "api_only", "single_gateway", "unknown"];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink" aria-label="Marker key">
      {scopes.map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5">
          <svg width="14" height="14" aria-hidden>
            <path d={markerPath(SCOPE_SHAPES[s], 7, 7, 4.5)} fill="rgb(var(--c-ink))" />
          </svg>
          {SCOPE_LABELS[s]}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <svg width="14" height="14" aria-hidden>
          <path d={markerPath("circle", 7, 7, 4.5)} fill="rgb(var(--c-ink))" />
        </svg>
        Filled: average over a day, week, month, quarter or year
      </li>
      <li className="inline-flex items-center gap-1.5">
        <svg width="14" height="14" aria-hidden>
          <path
            d={markerPath("circle", 7, 7, 4.5)}
            fill="rgb(var(--c-surface))"
            stroke="rgb(var(--c-ink))"
            strokeWidth={1.5}
          />
        </svg>
        Hollow: per-minute rate × 1,440 (instantaneous, may be a peak)
      </li>
    </ul>
  );
}

/**
 * Verified official disclosures (chart, rates, shares, totals, per company) and, apart from
 * them, analyst estimates. Never mixed into the OpenRouter series.
 */
export function DisclosuresView({ list = DISCLOSURES }: { list?: readonly Disclosure[] }) {
  const official = officialEntries(list);
  const estimates = estimateEntries(list);
  const groups = verifiedByCompany(official);
  const rates = official
    .filter((d) => tokensPerDay(d) != null)
    .sort((a, b) => (tokensPerDay(b) ?? 0) - (tokensPerDay(a) ?? 0));
  const shares = official.filter(isShare);
  const totals = official.filter((d) => d.period === "cumulative");
  const series: TimelineSeries[] = rateSeries(official).map((s) => ({
    key: s.key,
    label: `${s.company.split(/ [/(]/)[0] ?? s.company} · ${SCOPE_LABELS[s.scope].split(" (")[0]}`,
    color: companyColor(disclosureCompanyId(s.company)),
    shape: SCOPE_SHAPES[s.scope],
    points: s.points.map((p) => ({
      key: p.d.id,
      date: p.d.date,
      value: p.perDay,
      hollow: rateBasis(p.d) === "instant",
      tooltip: [
        { label: "as stated", value: `${asStatedValue(p.d)} ${PERIOD_LABELS[p.d.period]}` },
        { label: "scope", value: SCOPE_LABELS[p.d.scope] },
      ],
    })),
  }));
  const none = NO_OFFICIAL_TOTALS.join(", ").replace(/, ([^,]*)$/, " and $1");
  return (
    <div className="container-page space-y-8 py-8">
      <Notice tone="warn" title="Different scopes, different measurements">
        These are companies&rsquo; own statements. Each covers its own scope (all products, API
        only, one gateway) and none is comparable with the OpenRouter series elsewhere on this site,
        so they are kept apart. Rates are converted to tokens per day only so their size can be read
        side by side.
      </Notice>
      <Notice tone="info" title="No official totals from some companies">
        <span data-testid="no-official-totals">
          {none} have published no official token totals, so they do not appear among the official
          figures. Third-party guesses about them are listed only under analyst estimates.
        </span>
      </Notice>
      {series.length > 0 && (
        <ChartPanel
          title="Disclosed volumes over time"
          subtitle="Tokens per day on a log scale. Colour = company, shape = scope, one line per company and scope (lines never join different scopes)."
          description={`Log-scale timeline of ${rates.length} official rate disclosures from ${groups.length} companies.`}
          table={{
            columns: [
              { key: "company", label: "Company" },
              { key: "date", label: "Date" },
              { key: "scope", label: "Scope" },
              { key: "stated", label: "As stated" },
              { key: "basis", label: "Basis" },
              { key: "perDay", label: "Tokens / day", numeric: true },
              { key: "source", label: "Source" },
            ],
            rows: rates.map((d) => ({
              company: d.company,
              date: d.date,
              scope: SCOPE_LABELS[d.scope],
              stated: `${asStatedValue(d)} ${PERIOD_LABELS[d.period]}`,
              basis:
                rateBasis(d) === "instant"
                  ? "instantaneous (per minute × 1,440)"
                  : "average over the period",
              perDay: Math.round(tokensPerDay(d) ?? 0),
              source: d.source_url,
            })),
          }}
          notes={[
            "Peak vs average: hollow markers are per-minute throughput scaled to a day, which can describe a peak; filled markers are averages over their period.",
            "Only companies with a palette colour are coloured; others are grey and named by their direct label. Totals and shares have no daily rate and are listed separately.",
          ]}
          citations={[SOURCES_CITE]}
          legend={<ShapeKey />}
          testId="disclosure-timeline"
        >
          <DisclosureTimeline series={series} format={compact} />
        </ChartPanel>
      )}
      {rates.length > 0 && (
        <section aria-labelledby="rates">
          <h2 id="rates" className="section-title">
            Rates, normalised to tokens per day
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="data-table" data-testid="disclosure-rates">
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col">Date</th>
                  <th scope="col">Scope</th>
                  <th scope="col">As stated</th>
                  <th scope="col" className="n">
                    Tokens / day
                  </th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {rates.map((d) => (
                  <tr key={d.id}>
                    <td>{d.company}</td>
                    <td className="num">{d.date}</td>
                    <td>{SCOPE_LABELS[d.scope]}</td>
                    <td>{d.as_stated}</td>
                    <td className="n">{compact(tokensPerDay(d))}</td>
                    <td>
                      <SourceLink href={d.source_url}>link</SourceLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {shares.length > 0 && (
        <section aria-labelledby="shares" data-testid="disclosure-shares">
          <h2 id="shares" className="section-title">
            Shares (percentages, shown separately)
          </h2>
          <p className="mt-2 text-sm text-muted">
            These are percentages of a total, not token counts, so they are not on the chart.
          </p>
          <ul className="mt-4 space-y-1 text-sm">
            {shares.map((d) => (
              <li key={d.id}>
                <span className="font-semibold">{d.company}</span>: {d.value}% (
                {SCOPE_LABELS[d.scope]}, {longDate(d.date)}) &ldquo;{d.as_stated}&rdquo;{" "}
                <SourceLink href={d.source_url}>source</SourceLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {totals.length > 0 && (
        <section aria-labelledby="totals">
          <h2 id="totals" className="section-title">
            Cumulative totals
          </h2>
          <ul className="mt-4 space-y-1 text-sm">
            {totals.map((d) => (
              <li key={d.id}>
                <span className="font-semibold">{d.company}</span>: {compact(d.value)} tokens (
                {longDate(d.date)}) &ldquo;{d.as_stated}&rdquo;{" "}
                <SourceLink href={d.source_url}>source</SourceLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {groups.length === 0 ? (
        <p className="text-muted">No verified disclosures yet.</p>
      ) : (
        groups.map((g) => (
          <section key={g.company} aria-labelledby={`co-${g.company}`}>
            <h2 id={`co-${g.company}`} className="section-title">
              {g.company}
            </h2>
            <ul className="mt-4 grid gap-4 md:grid-cols-2">
              {g.entries.map((d) => (
                <Entry key={d.id} d={d} />
              ))}
            </ul>
          </section>
        ))
      )}
      {estimates.length > 0 && (
        <section
          aria-labelledby="estimates"
          className="border-t border-line/40 pt-8"
          data-testid="estimates"
        >
          <h2 id="estimates" className="section-title">
            Analyst estimates (not official)
          </h2>
          <Notice tone="warn" title="Not company figures" className="mt-4">
            These are third-party estimates or derivations, not statements by the companies. Some
            are explicitly rough. They are listed for context only and never mixed with the official
            figures above.
          </Notice>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {estimates.map((d) => (
              <Entry key={d.id} d={d} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
