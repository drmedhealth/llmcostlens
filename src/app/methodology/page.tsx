import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { DAILY_AUTO_LIMIT, POLL_WINDOW_DAYS } from "@/lib/data/live";
import { CC_BY_URL, OPENROUTER_RANKINGS_URL } from "@/lib/data/citation";
import { SCOPE_NOTE, TOKENIZER_CAVEAT } from "@/lib/config/site";
import { SPEND_CAVEAT } from "@/lib/analytics/cost";
import {
  BOOTSTRAP_RESAMPLES,
  GROWTH_DAYS,
  MAX_COMPARE,
  MIN_DAYS_IN_TOP,
  MIN_HISTORY_DAYS,
  MIN_RATIOS,
} from "@/lib/analytics/compare";
import { MAX_CHANGEPOINTS, MIN_SEGMENT } from "@/lib/analytics/changepoint";
import { STATUS_RULES } from "@/lib/analytics/lifecycle";
import { ANOMALY_WINDOW, ANOMALY_Z, MAD_SCALE } from "@/lib/analytics/robust";
import { MAX_QUOTE_WORDS, NO_OFFICIAL_TOTALS } from "@/lib/data/disclosures";
import {
  MARKETPLACE_CAVEAT,
  VERCEL_DOCS_URL,
  VERCEL_LEADERBOARD_URL,
  VERCEL_NOTICE,
} from "@/lib/data/vercel";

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
          <h3 id="top50">Only the daily top 50: missing is not zero</h3>
          <p>
            A model outside a day&rsquo;s top 50 has no row that day. Its usage is then{" "}
            <strong>unknown (below the cut-off), not zero</strong>. Everywhere a per-model series is
            analysed, such days are treated as censored: charts draw a gap, anomaly detection never
            tests them or uses them as a reference, changepoints and growth estimates leave them
            out, and lifecycle rules never read them as a retirement. Company series are sums of
            that company&rsquo;s models in the daily top 50, so a model entering or leaving the top
            50 moves its company&rsquo;s total.
          </p>
          <h3 id="provisional">The current day is provisional</h3>
          <p>
            A UTC day is complete only once it is over. The daily job requests data up to yesterday
            (UTC), and in live mode today&rsquo;s partial day is kept apart: it is never used by any
            statistic (day-over-day, week-over-week, anomalies, lifecycle, trend extrapolation,
            growth or changepoints). Trend charts may show it as a dashed, &ldquo;provisional, day
            in progress&rdquo; point, and the KPI strip notes it. The Vercel snapshot drops the day
            it was fetched on, for the same reason.
          </p>
          <p>
            A GitHub Action refreshes the snapshot shipped with the site once a day (03:17 UTC).
            When the site is built without a Data API key, it ships synthetic sample data instead
            and says so in a banner on every page.
          </p>

          <h3 id="vercel">Second source: Vercel AI Gateway</h3>
          <p>
            The <Link href="/sources">Sources</Link> page adds Vercel&rsquo;s{" "}
            <a href={VERCEL_LEADERBOARD_URL} target="_blank" rel="noreferrer">
              AI Gateway leaderboards
            </a>{" "}
            (
            <a href={VERCEL_DOCS_URL} target="_blank" rel="noreferrer">
              docs
            </a>
            ): daily percentage shares of requests, tokens and spend by lab and by model, text
            modality, from 1 October 2025. The export needs no key but sends no CORS headers, so a
            browser cannot read it; the daily GitHub job fetches it in 60-day pages, validates every
            row and commits <code>public/data/vercel-labs.json</code> and{" "}
            <code>vercel-models.json</code> with their licence block. The required notice:{" "}
            <em>{VERCEL_NOTICE}</em>
          </p>
          <p>
            Vercel lab ids and OpenRouter slug prefixes are mapped onto one set of company ids by a
            single, tested table (for example <code>zai</code> → Zhipu Z.ai, <code>alibaba</code> →
            Alibaba Qwen, <code>xai</code> and <code>spacexai</code> → xAI, and Vercel&rsquo;s{" "}
            <code>bytedance</code> with OpenRouter&rsquo;s <code>bytedance-seed</code> → ByteDance);
            model display names map by ordered name rules (Claude → Anthropic, GLM → Zhipu and so
            on). Anything unmatched is auto-labelled from its own id, so a new lab appears without a
            code change. {MARKETPLACE_CAVEAT}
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
              into the cached series. Today&rsquo;s part of that is provisional (see above).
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
              refresh at {DAILY_AUTO_LIMIT}, leaving headroom for the daily snapshot job. It resumes
              by itself after the next UTC midnight.
            </li>
          </ul>

          <h2>Normalisation</h2>
          <ul>
            <li>
              <strong>Company</strong> is the slug prefix (<code>anthropic/…</code>), mapped to a
              display name; aliases such as <code>meta-llama</code> and <code>bytedance-seed</code>{" "}
              fold into one company.
            </li>
            <li>
              <strong>Model</strong> names come from the models list. With <em>Merge variants</em>{" "}
              on, dated snapshots (<code>-2025-04-14</code>, <code>-20250414</code> or a month-day{" "}
              <code>-0414</code>) and <code>:variants</code> (for example <code>:free</code>) fold
              into their base model. Four-digit year-month tags such as <code>-2501</code> name
              different releases and are kept apart.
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
              extension uses the prediction interval of that regression at 80% (Student t quantile:
              exact for 1 to 4 degrees of freedom, Cornish-Fisher above). Days outside the top 50
              are left out of the fit. It is a{" "}
              <strong>naive trend extrapolation, not a prediction</strong>: it knows nothing about
              launches, price changes or outages.
            </li>
            <li>
              <strong>Lifecycle</strong>: launch is the model&rsquo;s <code>created</code> date (or
              its first day with traffic), peak is the maximum of the 7-day average, and half-life
              is the days from peak until the average first falls to half. Series that start on the
              first day of the data are flagged as possibly earlier.
            </li>
            <li>
              <strong>New entrants</strong> are models whose catalogue launch date is in the last 14
              days. Without a launch date, a model whose first day in the rankings is in the last 14
              days is listed as &ldquo;entered the top 50&rdquo;, not as new: it may be an older
              model whose usage grew.
            </li>
          </ul>

          <h2 id="lifecycle">Lifecycle status</h2>
          <p>
            Every model gets one status, re-evaluated at the last complete day of the data on every
            refresh (live mode included). The first rule that applies wins:
          </p>
          <ol>
            <li>
              <strong>Retired</strong>: absent from OpenRouter&rsquo;s live catalogue (once it has
              loaded), or its announced <code>expiration_date</code> has passed. Nothing else
              retires a model; in particular, leaving the daily top 50 does not.
            </li>
            <li>
              <strong>Sunsetting</strong>: the catalogue gives an <code>expiration_date</code> that
              is today or later; the badge says &ldquo;retires &lt;date&gt;&rdquo;.
            </li>
            <li>
              <strong>New</strong>: catalogue <code>created</code> within {STATUS_RULES.newDays}{" "}
              days. Only when the catalogue has no launch date: first seen in the rankings within{" "}
              {STATUS_RULES.newDays} days, labelled &ldquo;entered the top 50&rdquo; (not counting a
              series that starts on the first day of the data, whose launch is unobserved).
            </li>
            <li>
              <strong>Rising</strong>: a robust growth outlier. For each model g = ln(1 + tokens in
              the last 7 days) − ln(1 + tokens in the 7 before). Against the models with traffic in
              both weeks, z = (g − median) / ({MAD_SCALE} × MAD); Rising needs z &gt;{" "}
              {STATUS_RULES.risingZ} and a better 7-day rank than the week before.
            </li>
            <li>
              <strong>Below top 50</strong>: still in OpenRouter&rsquo;s catalogue, but outside the
              daily top 50 for the last {STATUS_RULES.belowTopDays} or more days. This is a
              visibility limit of the data source, not a retirement: the model is still offered and
              its usage is simply below the cut-off.
            </li>
            <li>
              <strong>Status unknown</strong>: the same {STATUS_RULES.belowTopDays}-day absence
              while the catalogue is loading or could not be fetched. Without the catalogue a
              retirement cannot be told apart from low usage, so no model is ever marked Retired
              then.
            </li>
            <li>
              <strong>Stable</strong>: none of the above.
            </li>
          </ol>
          <p>
            Badges show an icon and a word, never colour alone. The{" "}
            <Link href="/lifecycle">Lifecycle</Link> timeline marks launch (circle), the peak of the
            7-day average (triangle), an announced retirement (hollow diamond) and a retirement
            (cross).
          </p>

          <h2 id="insights">Insights methods</h2>
          <ul>
            <li>
              <strong>Anomalies</strong>: on y = ln(1 + daily tokens), each day is compared with the
              observed days among the {ANOMALY_WINDOW} days before it (the day itself excluded):
              robust z = (y − median) / ({MAD_SCALE} × MAD). |z| &gt; {ANOMALY_Z} is flagged
              (Iglewicz and Hoaglin&rsquo;s cut-off). Days outside the top 50 are censored: never
              tested, never in a reference window, and a day is tested only when at least half its
              window was observed. A model leaving the top 50 is listed as its own event
              (&ldquo;left the top 50&rdquo;), not as a drop. Run per company and per model.
            </li>
            <li>
              <strong>Changepoints</strong>: changes in <em>trend</em>, not just level. Each regime
              is a straight line in ln(tokens), with its own level and growth rate, so steady
              exponential growth is one regime. The best segmentation for each number of changes is
              found exactly by dynamic programming, and a change is kept only if it lowers the
              squared error by more than 3 ln(n) σ², the BIC penalty for a location, a level and a
              slope. σ = {MAD_SCALE} × MAD of the residuals of the most flexible fit, corrected for
              the parameters used and widened by √((1 + ρ) / (1 − ρ)) for positive lag-1
              autocorrelation ρ, so day-to-day wiggles are not read as regimes. Regimes are at least{" "}
              {MIN_SEGMENT} days; at most {MAX_CHANGEPOINTS} changes. Days outside the top 50 are
              left out. Regimes are shown as alternating solid bands with each fitted trend line.
            </li>
            <li>
              <strong>Growth decomposition</strong>: average tokens per day in the first and last 7
              days of the window. Each company&rsquo;s contribution is (after − before) / total
              before, and the contributions add up exactly to the total growth (a waterfall). The
              unattributed <code>other</code> row is excluded.
            </li>
            <li>
              <strong>Launch cohorts</strong>: models grouped by the month they launched (catalogue
              date, else first day in the top 50); the last six months are kept apart and older
              months pooled as &ldquo;Earlier&rdquo;. Each cohort&rsquo;s daily share of identified
              tokens is stacked to 100%.
            </li>
            <li>
              <strong>Concentration</strong>: HHI, the share of the largest company (top-1) and the
              three largest (top-3), and the Gini coefficient over companies with traffic that day,
              G = Σᵢ Σⱼ |xᵢ − xⱼ| / (2 n² x̄).
            </li>
          </ul>

          <h2 id="compare">Comparing models</h2>
          <ul>
            <li>
              Two to {MAX_COMPARE} models, chosen in the page and kept in the link (
              <code>?m=a,b,c</code>).
            </li>
            <li>
              <strong>Indexed growth</strong>: the 7-day average divided by the first full 7-day
              average after the model&rsquo;s first day in the data, × 100, on days since then.
            </li>
            <li>
              <strong>Weekly growth with a 90% band</strong>: for each of the last {GROWTH_DAYS}{" "}
              days on which the model was in the top 50 both that day and a week earlier, r =
              ln(tokens) − ln(tokens a week earlier), which cancels the weekday cycle; weekly growth
              = e<sup>mean r</sup> − 1. The band is a moving-block bootstrap (blocks of 7 days,{" "}
              {BOOTSTRAP_RESAMPLES.toLocaleString("en-US")} resamples, 5th and 95th percentiles)
              driven by a generator seeded from the model id, so it is the same on every load.
            </li>
            <li>
              Growth is shown only after {MIN_HISTORY_DAYS} days of history, with at least{" "}
              {MIN_DAYS_IN_TOP} of the last {GROWTH_DAYS} days in the top 50 and {MIN_RATIOS} paired
              days; otherwise the model is &ldquo;too new to estimate&rdquo;. A launch compared with
              a week of absence would otherwise read as millions of per cent. Displayed growth is
              capped at &gt; +999%.
            </li>
            <li>
              <strong>Verdict</strong>: sentences generated from these numbers. A model is called
              faster-growing only when the two 90% bands do not overlap; otherwise it says the race
              is too close to call. When every model is shrinking it says which shrinks least. The
              price line uses your prompt share from the Cost page.
            </li>
          </ul>

          <h2 id="tasks">Top models by task</h2>
          <ul>
            <li>
              Source: OpenRouter&rsquo;s task classifications from its Data API (
              <code>/api/v1/classifications/task?window=7d</code>, CC BY 4.0), fetched once a day
              into <code>public/data/tasks.json</code> by the same workflow as the rankings.
            </li>
            <li>
              OpenRouter labels a <em>sample</em> of requests by task and publishes only shares:
              each task&rsquo;s share of classified tokens and requests over the last 7 days, and
              each top model&rsquo;s share within that task. Unlabelled traffic is excluded, there
              are no absolute volumes and no spend, so these shares are not comparable with the
              token totals elsewhere on the site.
            </li>
            <li>
              Model shares list the top models only, so they can add up to less than 100%.
              &ldquo;Leads the most tasks&rdquo; counts the tasks where a company&rsquo;s model has
              the highest share.
            </li>
            <li>
              Company badges are our own monograms in each company&rsquo;s chart colour, not company
              logos.
            </li>
          </ul>

          <h2 id="sources">Comparing sources</h2>
          <ul>
            <li>
              Like with like: both sides are shares of that source&rsquo;s <em>total</em> tokens
              (OpenRouter&rsquo;s total includes its <code>other</code> row; Vercel&rsquo;s lab
              shares cover every lab). Only companies present in both sources are named; every other
              company, and OpenRouter&rsquo;s unattributed long tail, is pooled into
              &ldquo;Other&rdquo; on each side, so both sides add up to 100% over the same names.
              Only complete dates covered by both are used. A shared company&rsquo;s OpenRouter
              share counts only its models in the daily top 50.
            </li>
            <li>
              While the site ships synthetic sample rankings, only the Vercel views are shown:
              comparing synthetic numbers with real ones would mean nothing.
            </li>
            <li>
              <strong>Divergence</strong> = Vercel share − OpenRouter share, in percentage points,
              7-day average.
            </li>
            <li>
              <strong>Rank agreement</strong>: each day, Spearman&rsquo;s ρ (Pearson correlation of
              average ranks, ties shared) between the two sources&rsquo; company shares, over the
              companies present in both (the pooled Other is not a company). Its trend is an
              ordinary least squares slope of ρ on time.
            </li>
            <li>
              <strong>Who earns per token</strong>: on Vercel, a lab&rsquo;s average spend share
              divided by its average token share. Above 1 means its tokens cost more than the
              gateway average. Labs under 0.2% of tokens are left out.
            </li>
          </ul>

          <h2 id="share">Shareable views</h2>
          <p>
            The window (<code>w</code>), company filter (<code>company</code>), merge-variants
            switch (<code>merge</code>) and selected models (<code>m</code>) live in the address bar
            on every dashboard page and update with <code>history.replaceState</code>, so changing a
            filter adds no history entries. &ldquo;Copy link&rdquo; copies that address.
          </p>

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
            <Link href="/disclosures">Disclosures</Link> page, each with its scope and source, and a
            quote of at most {MAX_QUOTE_WORDS} words. They measure different things and are never
            mixed into the OpenRouter series. Rates (per minute, day, week, month, quarter or year)
            are converted to tokens per day; per-minute rates (× 1,440) are drawn hollow because
            they describe instantaneous throughput, possibly a peak, while longer periods are
            averages. Shares are percentages and are listed apart from token counts. Lines join only
            disclosures with the same company and scope. Only verified official entries are in the
            main view; analyst estimates are in their own, labelled section.{" "}
            {NO_OFFICIAL_TOTALS.join(", ").replace(/, ([^,]*)$/, " and $1")} have published no
            official token totals.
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
