import { ExternalLink } from "lucide-react";

import { Notice } from "@/components/ui/Notice";
import { compact, longDate } from "@/lib/analytics/format";
import {
  DISCLOSURES,
  SCOPE_LABELS,
  isShare,
  tokensPerDay,
  verifiedByCompany,
  type Disclosure,
} from "@/lib/data/disclosures";

const PERIOD_LABELS: Record<Disclosure["period"], string> = {
  per_month: "per month",
  per_day: "per day",
  per_minute: "per minute",
  per_quarter: "per quarter",
  per_year: "per year",
  cumulative: "cumulative",
  share_percent: "share",
};

function Entry({ d }: { d: Disclosure }) {
  const daily = tokensPerDay(d);
  return (
    <li className="panel p-4" data-testid="disclosure">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip">{SCOPE_LABELS[d.scope]}</span>
        <span className="font-mono text-[11px] text-muted">{longDate(d.date)}</span>
      </div>
      <p className="mt-2 font-display text-lg font-semibold text-ink">
        &ldquo;{d.as_stated}&rdquo;
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">As stated</dt>
        <dd className="num">
          {isShare(d) ? `${d.value}%` : `${compact(d.value)} ${d.unit}`} {PERIOD_LABELS[d.period]}
        </dd>
        {daily != null && (
          <>
            <dt className="text-muted">Per day</dt>
            <dd className="num">≈ {compact(daily)} tokens / day</dd>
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
        </a>
        {d.secondary_url && (
          <a
            href={d.secondary_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            Second source <ExternalLink aria-hidden className="size-3.5" />
          </a>
        )}
      </p>
    </li>
  );
}

/** Verified official disclosures, grouped by company. Never mixed into the OpenRouter series. */
export function DisclosuresView({ list = DISCLOSURES }: { list?: readonly Disclosure[] }) {
  const groups = verifiedByCompany(list);
  const rates = list
    .filter((d) => d.verified && tokensPerDay(d) != null)
    .sort((a, b) => (tokensPerDay(b) ?? 0) - (tokensPerDay(a) ?? 0));
  const shares = list.filter((d) => d.verified && isShare(d));
  return (
    <div className="container-page space-y-8 py-8">
      <Notice tone="warn" title="Different scopes, different measurements">
        These are companies&rsquo; own statements. Each covers its own scope (all products, API
        only, one gateway) and none is comparable with the OpenRouter series elsewhere on this site,
        so they are kept apart. Rates are converted to tokens per day only so their size can be read
        side by side.
      </Notice>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {shares.length > 0 && (
        <section aria-labelledby="shares">
          <h2 id="shares" className="section-title">
            Shares (shown separately)
          </h2>
          <ul className="mt-4 space-y-1 text-sm">
            {shares.map((d) => (
              <li key={d.id}>
                <span className="font-semibold">{d.company}</span>: {d.value}% (
                {SCOPE_LABELS[d.scope]}, {longDate(d.date)})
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
    </div>
  );
}
