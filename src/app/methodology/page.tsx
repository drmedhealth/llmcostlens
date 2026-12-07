import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { DAILY_AUTO_LIMIT, POLL_WINDOW_DAYS } from "@/lib/data/live";
import { CC_BY_URL, OPENROUTER_RANKINGS_URL } from "@/lib/data/citation";
import { SCOPE_NOTE, TOKENIZER_CAVEAT } from "@/lib/config/site";
import { SPEND_CAVEAT } from "@/lib/analytics/cost";

export const metadata: Metadata = {
  title: "Methodology",
  description:
    "Where the numbers come from, how models and companies are normalised, and how every statistic is computed.",
  alternates: { canonical: "/methodology" },
};

export default function MethodologyPage() {
  return (
    <PageShell>
      <PageHeader
        eyebrow="Methodology"
        title="How the numbers are made"
        lead="Every figure on this site is computed in your browser from public data, with the formulas below. Nothing is hand-edited."
      />
      <div className="container-page py-14">
        <article className="prose-page">
          <h2>Data source</h2>
          <p>
            Token counts come from OpenRouter&rsquo;s rankings Data API (
            <code>/api/v1/datasets/rankings-daily</code>): for each UTC day, the top 50 models by
            total tokens plus one <code>other</code> row for everything else. The data is published
            under{" "}
            <a href={CC_BY_URL} target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            ; see{" "}
            <a href={OPENROUTER_RANKINGS_URL} target="_blank" rel="noreferrer">
              openrouter.ai/rankings
            </a>
            . Only these CC BY rankings are stored with the site, with the citation on every chart
            and export.
          </p>
          <p>
            Model names, launch dates, context lengths and list prices are looked up live by your
            browser from OpenRouter&rsquo;s public <code>/api/v1/models</code> endpoint, kept in
            memory and sessionStorage for the session, and are not redistributed. Each model links
            to its page on OpenRouter. If that lookup fails, names fall back to tidied-up slugs and
            the cost views say pricing is unavailable.
          </p>
          <p>{SCOPE_NOTE}</p>
          <p>
            A GitHub Action refreshes the snapshot shipped with the site once a day (03:17 UTC).
            When the site is built without a Data API key, it ships synthetic sample data instead
            and says so in a banner on every page.
          </p>

          <h2>Live mode and the request budget</h2>
          <p>
            With your own OpenRouter key saved in Settings, your browser calls the Data API
            directly. OpenRouter allows 500 Data API requests a day per account, shared with
            anything else using that account, so live mode is frugal:
          </p>
          <ul>
            <li>
              The full 366-day window is fetched once, on first load in a tab or when you press
              Refresh now.
            </li>
            <li>
              Each automatic refresh fetches only the last {POLL_WINDOW_DAYS} days and merges them
              into the cached series.
            </li>
            <li>
              The interval is yours: 5 minutes (default), 15, 60, or manual only. It is never under
              2 minutes.
            </li>
            <li>
              Refreshing pauses while the tab is hidden and backs off exponentially after a 429 or
              server error.
            </li>
            <li>
              The browser counts its requests per UTC day (shown in Settings) and stops automatic
              refresh at {DAILY_AUTO_LIMIT}, leaving headroom for the daily snapshot job.
            </li>
          </ul>

          <h2>Normalisation</h2>
          <ul>
            <li>
              <strong>Company</strong> is the slug prefix (<code>anthropic/…</code>), mapped to a
              display name; aliases such as <code>meta-llama</code> fold into one company.
            </li>
            <li>
              <strong>Model</strong> names come from the models list. With <em>Merge variants</em>{" "}
              on, dated snapshots and <code>:variants</code> (for example <code>:free</code>) fold
              into their base model.
            </li>
            <li>
              <strong>Family</strong> comes from ordered pattern rules (Claude tiers, GPT
              generations, Gemini Pro/Flash, Llama, Qwen, DeepSeek V/R and so on) with a fallback to
              the leading words of the name. The model list itself is never hard-coded.
            </li>
          </ul>

          <h2>Statistics</h2>
          <ul>
            <li>
              <strong>Share</strong> = a group&rsquo;s tokens divided by all tokens that day, the{" "}
              <code>other</code> row included.
            </li>
            <li>
              <strong>DoD</strong> compares the latest day with the day before. <strong>WoW</strong>{" "}
              and <strong>MoM</strong> compare the last 7 (or 30) days with the 7 (or 30) before,
              which removes the weekday cycle.
            </li>
            <li>
              <strong>7-day average</strong> is a trailing mean. Ranks in the bump chart use it so
              weekday noise does not reshuffle the lines.
            </li>
            <li>
              <strong>Rank change</strong> compares the window with the previous window of the same
              length.
            </li>
            <li>
              <strong>HHI</strong> (Herfindahl-Hirschman Index) is the sum of squared company shares
              in percent, 0 to 10,000, with the <code>other</code> row excluded. Reading bands
              follow the 2023 US DOJ/FTC merger guidelines: above 1,800 highly concentrated, 1,000
              to 1,800 moderately.
            </li>
            <li>
              <strong>Trend</strong>: ordinary least squares of ln(tokens) on day over the last 28
              days. Weekly growth = e<sup>7b</sup> − 1; doubling time = ln 2 / b. The 14-day
              extension uses the prediction interval of that regression at 80% (Student t quantile).
              It is a <strong>naive trend extrapolation, not a prediction</strong>: it knows nothing
              about launches, price changes or outages.
            </li>
            <li>
              <strong>Lifecycle</strong>: launch is the model&rsquo;s <code>created</code> date (or
              its first day with traffic), peak is the maximum of the 7-day average, and half-life
              is the days from peak until the average first falls to half. Series that start on the
              first day of the data are flagged as possibly earlier.
            </li>
            <li>
              <strong>New entrants</strong> are models whose first day with traffic is in the last
              14 days.
            </li>
          </ul>

          <h2>Estimated spend</h2>
          <p>
            Rankings report total tokens only. Spend = tokens × (p × prompt price + (1 − p) ×
            completion price), with p, the prompt share, defaulting to 0.8 and adjustable on the
            Cost page. Models without a list price are excluded, never counted as free.
          </p>
          <p>{SPEND_CAVEAT}</p>

          <h2>Comparing companies</h2>
          <p>{TOKENIZER_CAVEAT}</p>

          <h2>Official disclosures</h2>
          <p>
            Figures that companies state publicly are on the{" "}
            <Link href="/disclosures">Disclosures</Link> page, each with its scope and source. They
            measure different things and are never mixed into the OpenRouter series.
          </p>

          <h2>The analyst</h2>
          <p>
            The <Link href="/analyst">Analyst</Link> builds a numeric summary in code. An AI model
            you choose only turns that summary into prose and answers questions about it. It does
            not see raw data beyond the summary and does not decide any number.
          </p>
        </article>
      </div>
    </PageShell>
  );
}
