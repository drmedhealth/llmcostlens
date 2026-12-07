# LLMCostLens

**Live, browser-only analytics of AI token usage by company and model, with estimated spend.**
Open data from OpenRouter, honest statistics, 3D views, and no server. Bring your own key.

[llmcostlens.com](https://llmcostlens.com) · MIT · Developed by **Dr. Nilesh Panchal**

## Features

- **Overview**: a 3D "Token Skyline" hero, KPI strip (tokens, DoD / WoW / MoM, top model, HHI,
  estimated spend), company share stack with brush zoom, a model leaderboard with sparklines and
  rank changes, a "what changed this week" panel and a ticker.
- **Models** (`/models`, `/models?m=<slug>`): sortable table, rank-over-time bump chart, bar race,
  and a detail view with a 7-day average, lifecycle (launch, peak, half-life) and a 14-day
  **naive trend extrapolation, not a prediction**, with an 80% band.
- **Companies** (`/companies`, `/companies?c=<id>`): treemap (company > family > model), family
  stack over time, small multiples with shared or independent scales, and HHI with the 2023
  DOJ/FTC reading bands.
- **Cost** (`/cost`): log-log price vs volume, estimated spend by company, and prices per million
  tokens. Spend = tokens × (p × prompt + (1 − p) × completion), with p on a slider (default 0.8).
- **Tasks** (`/tasks`): top models by task (code generation, debugging, extraction, writing…)
  as a category treemap from OpenRouter's open task classifications, with each task's model
  ranking, token or request share, and which companies lead the most tasks. Shares of sampled,
  classified traffic over the last 7 days, not spend.
- **My usage** (`/my-usage`): track your own AI spend and find savings, privately.
  - **Import:** CSV or JSON. OpenRouter Activity export, OpenAI and Anthropic console exports and
    their usage / cost API JSON (Anthropic cents converted), Google Cloud billing cost table,
    LiteLLM spend logs, Langfuse exports, or any file with a date, model and cost or tokens.
    Columns (including cached, cache-write and reasoning tokens, provider and API key / app /
    project) are detected by ranked rules and can be corrected; cost unit (dollars, cents,
    micros) is selectable. Or import the last 30 days straight from OpenRouter's
    `GET /api/v1/activity` with a management key (used once, not saved).
  - **Analysis:** spend by model, day, key and provider; 30-day, 7-day and annual run rate;
    month-end and 30-day **forecast** (weekday seasonality, capped trend, 80% range) with a
    **budget burn-down**; **unusual-day detection** (rolling median + MAD) naming the model and
    key that jumped; a **what-changed waterfall** (volume, model mix, price per token);
    **prompt-caching** savings made and still available; cost and tokens **per request** (with
    percentiles for per-request logs); **billed vs list price** reconciliation.
  - **Savings:** cheaper models **to test** (at least 30% cheaper at list price, enough context,
    not retiring, not batch or preview, real recent volume on OpenRouter; same company first),
    a **what-if simulator** (move traffic, cache more, batch more), and data-triggered tips.
  - **Share:** download an aggregate summary (JSON, no raw rows) or print to PDF.
  - Optionally check one OpenRouter key's spend via `GET /api/v1/key`. The file never leaves
    the browser; only a budget you type is remembered.
- **Terrain** (`/terrain`): explorable 3D bar terrain (orbit, keyboard, presets, time scrubber,
  company filter) with a heatmap alternative.
- **Compare** (`/compare?m=a,b,c`): 2 to 4 models side by side. Indexed growth (launch = 100),
  share and rank over time, live prices, 7-day averages, 28-day growth with a seeded
  moving-block bootstrap 90% interval and a deterministic verdict. Growth needs at least 28
  days of history and 21 days in the top 50; younger models read "too new to estimate".
- **Lifecycle** (`/lifecycle`): every model is Retired (absent from OpenRouter's live catalogue,
  or its announced expiration date has passed), Sunsetting (expiration date announced), New,
  Rising, Below top 50 (still in the catalogue, outside the daily top 50 for 7+ days) or
  Stable, by tested rules that recompute on each refresh. If the catalogue lookup fails nobody
  is called Retired: those models read "Status unknown". Feeds, a swimlane timeline and
  launch/retire markers on the trend chart. Badges (icon + text) also appear in the models
  table, the leaderboard and model detail.
- **Insights** (`/insights`): robust anomalies (rolling median + MAD z-score, |z| > 3.5, never
  on days a model was outside the top 50, which are logged as exits instead), changepoints
  (segmented linear regression on log tokens with a BIC penalty and a robust,
  autocorrelation-aware noise estimate) as regime shading with per-regime weekly growth, a
  growth decomposition waterfall, launch-month cohorts, and HHI / top-1 / top-3 / Gini over
  time.
- **Sources** (`/sources`): OpenRouter vs Vercel AI Gateway share by company, like with like:
  only companies present in both sources are named, the rest are pooled into Other on each
  side, and both sides are shares of all tokens. Divergence in percentage points, daily
  Spearman ρ over the shared companies, and spend vs token share on Vercel. In sample mode only
  the Vercel views are shown. Different marketplaces, different customers: gaps describe
  customer bases, not truth.
- **Disclosures** (`/disclosures`): verified official statements from companies, each with its
  scope and source, normalised to tokens per day on a log timeline that never joins scopes,
  never mixed into the OpenRouter series. Share-of-traffic figures sit in their own section and
  analyst estimates are listed separately as "not official".
- **Shareable views**: the window, company filter, variant merge and selected models live in
  the URL on every dashboard route, with a **Copy link** button.
- **Analyst** (`/analyst`): a numeric summary computed in code; your own AI key only narrates it
  (streaming), with suggested questions.
- Every chart has an accessible name, **View as table**, keyboard tooltips, a legend that is not
  colour-only, light and dark themes, CSV / SVG / PNG export and the data citation.

## How it works

The site is a static Next.js export. On a dashboard route (overview, models, companies, cost,
compare, lifecycle, insights, sources, terrain, analyst) the browser:

1. reads `public/data/rankings.json`, the daily snapshot of OpenRouter's rankings Data API
   (top 50 models per day plus an `other` row, last 366 days);
2. looks up OpenRouter's public model list (`/api/v1/models`, no key) for names, launch dates,
   context and list prices, cached in memory and sessionStorage for the session only;
3. computes everything (shares, ranks, moving averages, HHI, OLS trends, spend) in the browser.

Static pages (methodology, disclosures, settings, support, privacy, terms, 404) load no rankings
and make no request to OpenRouter.

Only complete UTC days are analysed. The daily job asks for data up to yesterday; in live mode
today's partial total is shown only as a dashed "provisional, day in progress" point on trend
charts and in a KPI footnote, and is left out of every statistic. Days a model spent outside
the daily top 50 are unknown (censored), not zero: charts show a gap there.

If the price lookup fails, the dashboard still works with tidied-up slugs and the cost views say
"pricing unavailable" with a retry button.

### Live mode

Save an OpenRouter key in **Settings > Live data** and the browser calls the Data API itself.
OpenRouter allows **500 Data API requests a day per account**, shared with the daily job, so:

- the full 366-day window is fetched once per tab (or on **Refresh now**);
- each refresh fetches only the last 2 days and merges them in;
- the interval is 5 min (default), 15 min, 60 min or manual, never under 2 minutes;
- it pauses while the tab is hidden and backs off exponentially on 429;
- a per-UTC-day request count is shown in Settings and auto-refresh stops at 400, then resumes
  by itself just after the next UTC midnight.

## Data sources and licences

| Data                       | Source                               | Licence / handling                                                                |
| -------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| Daily tokens by model      | OpenRouter rankings Data API         | **CC BY 4.0**. Stored in `public/data/rankings.json` with its `meta` block.       |
| Model names, dates, prices | OpenRouter `/api/v1/models`          | Looked up live by each browser and **not redistributed** (OpenRouter Terms).      |
| Top models by task (7 day) | OpenRouter task classifications API  | **CC BY 4.0**. Shares only, stored in `public/data/tasks.json`, refreshed daily.  |
| Daily share by lab / model | Vercel AI Gateway leaderboards       | **CC BY 4.0**. Committed in `public/data/vercel-{labs,models}.json`, with notice. |
| Official disclosures       | Company statements, linked per entry | Quoted with source links; `src/data/disclosures.json`, `kind` official/estimate.  |

Wherever data is shown or exported this citation appears:

> Source: OpenRouter (openrouter.ai/rankings), as of `<meta.as_of>`. Licensed under CC BY 4.0.

and wherever Vercel data appears:

> © 2026 Vercel. "AI Gateway Leaderboard Data" is licensed under CC BY 4.0.
> https://creativecommons.org/licenses/by/4.0/

The Vercel export cannot be read from a browser, so it is fetched at build/refresh time only;
the browser never contacts vercel.com and the CSP is unchanged.

Until the first real snapshot is published, the site ships **synthetic sample data**
(`npm run data:sample`, `meta.sample: true`) and shows a "Sample data, not real usage" banner.

Caveats shown in the app: OpenRouter is one marketplace, not any company's total usage;
tokenizers differ between companies; spend is an estimate at list price that ignores caching,
discounts, free and BYOK traffic.

## Privacy and BYOK

No backend, no accounts, no analytics. Keys are encrypted with AES-GCM using a non-extractable
Web Crypto device key in IndexedDB; only ciphertext is in localStorage
(`llmcostlens.apiKeys.v1`). Each key goes only to its own provider. See [SECURITY.md](SECURITY.md).

AI providers for the analyst: Anthropic (default `claude-opus-5-5`), OpenAI, Google Gemini,
OpenRouter, or a local Ollama.

## Run locally

Requires Node 22.

```bash
npm ci
npm run dev            # http://localhost:3701
```

Quality gate (all must pass with zero warnings):

```bash
npm run lint && npm run typecheck && npm run format:check && npm test && npm run build && npm run test:e2e
```

`npm run test:e2e` serves `out/` on port 4701 with every external request mocked.
`npm run preview` serves the export locally.

### Data refresh

```bash
OPENROUTER_API_KEY=sk-or-... npm run data:fetch   # refreshes public/data/rankings.json
npm run data:sample                                # regenerates the synthetic sample
node scripts/fetch-vercel.mjs                      # refreshes public/data/vercel-*.json (no key)
```

The **Refresh data** workflow (`.github/workflows/refresh-data.yml`) runs daily at 03:17 UTC and
on demand. Add the repository secret **`OPENROUTER_DATA_KEY`** (an OpenRouter API key); without
it the OpenRouter step skips with a notice. The Vercel step needs no key and runs every day
regardless. It commits only when the data changed.

## Deploy

`render.yaml` is a Render Blueprint for a static site (`npm ci && npm run build`, publish `out/`)
with a rewrite per route, security headers, the CSP and the domains `llmcostlens.com` and
`www.llmcostlens.com`. The `postbuild` step (`scripts/flatten-segment-prefetch.mjs`) is required
so Next 16 prefetches work on a static host.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Support the project at
[llmcostlens.com/support](https://llmcostlens.com/support).

## Licence

MIT © 2026 Dr. Nilesh Panchal. Not affiliated with OpenRouter or any AI company; names identify
models only.
