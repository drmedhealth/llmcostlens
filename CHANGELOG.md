# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- My usage, advanced analysis: JSON import (OpenRouter /activity, OpenAI and Anthropic usage
  and cost reports, LiteLLM, Langfuse, JSON Lines) and one-click import of the last 30 days
  from OpenRouter with a management key; cached / cache-write / reasoning token, provider and
  API key columns; cost units (dollars, cents, micros); month-end forecast with an 80% range
  and a remembered monthly budget; unusual-day detection naming the model and key that jumped;
  volume / mix / rate waterfall; prompt-caching savings; cost per request and percentiles;
  billed vs list price check; what-if simulator; model-fit tip; summary download and print.
  OpenRouter cache read / write prices are now kept in the model catalogue.

- `/my-usage`: a free, private personal spend tracker. Upload a usage CSV (OpenRouter,
  OpenAI, Anthropic or any similar export; columns auto-detected and editable) for spend by
  model and per day, a 30-day run rate, cheaper models to test with estimated savings, and
  data-triggered cost tips. Optional one-off OpenRouter key spend check. Nothing is uploaded
  or stored.

- "1D · Latest day" window, now the default: the most recent complete UTC day, labelled with
  its US Eastern span (OpenRouter days run 7 PM to 7 PM EST). Trend charts keep a 30-day
  backdrop. Returning visitors move to the new default once.
- Live mode: a "Today so far" panel with the day in progress (partial, never in statistics),
  with update times in Eastern time.

- `/tasks`: top models by task from OpenRouter's task classifications (CC BY 4.0, 7-day
  shares), refreshed daily into `public/data/tasks.json`; category treemap, per-task model
  ranking, token/request share toggle and "who leads the most tasks".
- Company monogram badges (own design, not logos) in the leaderboard, models, companies, cost
  and tasks views.
- Overview callout: the data is OpenRouter and Vercel AI Gateway traffic, not company totals,
  with a link to company-reported figures.

### Fixed

- Overview leaderboard fits phone screens: rank change and the 30-day trend move under the
  rank and model name below 768px instead of scrolling sideways.
- E2E tests build against the deterministic sample data, so the daily data refresh cannot
  break CI.

## [1.1.0] - 2026-12-06

### Added

- `/compare`: 2 to 4 models with indexed growth, share, rank, live prices, 7-day averages, a
  seeded moving-block bootstrap 90% interval on 28-day growth and a deterministic verdict.
- `/lifecycle`: New / Rising / Sunsetting / Retired / Stable statuses from tested rules, feeds,
  swimlane timeline and launch/retire markers; badges in the models table, leaderboard and
  model detail.
- `/insights`: rolling-median + MAD robust anomalies, BIC-penalised changepoints,
  growth decomposition waterfall, launch cohorts, HHI / top-1 / top-3 / Gini over time.
- `/sources`: Vercel AI Gateway leaderboard data (CC BY 4.0, committed snapshots) beside
  OpenRouter, with divergence, daily Spearman rank agreement and spend vs token share.
- Daily Vercel refresh in the data workflow (runs with or without the OpenRouter secret).
- URL state (window, company, merge, models) on dashboard routes and a Copy link button.

### Fixed

- Lifecycle: a model is Retired only when it is absent from the live catalogue or its announced
  expiration date has passed (an expiration date now wins over a run of zero days). New "Below
  top 50" status for catalogued models outside the top 50 for 7+ days, and "Status unknown"
  instead of Retired when the catalogue lookup fails. New entrants prefer the catalogue launch
  date and say when a date is only the first day in the top 50.
- The current UTC day is provisional everywhere: the daily job ends at yesterday, the Vercel
  snapshot's partial day is dropped, and live mode shows today only as a dashed marker and a
  KPI footnote, outside every statistic.
- Days outside the top 50 are censored, not zero: no anomalies on them (exits are logged
  instead), gaps in charts, and 7-day averages over observed days only.
- Changepoints: segmented linear regression on log tokens (optimal partitioning, BIC penalty,
  robust autocorrelation-aware sigma). Smooth exponential growth no longer yields regimes.
- Compare: growth needs 28 days of history and 21 days in the top 50 ("too new to estimate"
  otherwise), displayed percentages are capped, and the verdict handles all-shrinking sets.
- Sources: like with like (shared companies named, the rest pooled into Other on each side,
  shares of all tokens), one shared company mapping table (ByteDance Seed / Doubao fixed),
  Spearman over shared companies, and Vercel-only views in sample mode.
- Static pages no longer fetch the rankings or call OpenRouter; data loads only on dashboard
  routes.
- Variant merging no longer strips version numbers such as `-1024`; compact numbers no longer
  print "1000K" at unit boundaries; exact small-df t quantiles; live polling resumes after the
  daily budget resets; live refreshes keep the snapshot's window in the data meta.
- Hosting and CI: image Content-Type for the Open Graph and Apple icons on Render; the data
  workflow runs with least privilege (read-only fetch job without install scripts or persisted
  credentials, validation against the browser schemas, a separate write-only commit job).

### Changed

- Disclosures: `kind` (official / estimate), per-week periods, share-of-traffic figures kept as
  percentages in their own section, quotes capped at 25 words, log timeline by scope.

## [1.0.0] - 2026-12-06

### Added

- Overview with the 3D Token Skyline, KPI strip, company share stack with brush zoom,
  leaderboard with sparklines and rank changes, weekly insights and ticker.
- Models (table, bump chart, bar race, detail with lifecycle and labelled trend extrapolation),
  Companies (treemap, family stack, small multiples, HHI), Cost (price vs volume, spend by
  company, price table, prompt-share slider), Terrain (3D with heatmap alternative),
  Disclosures, Methodology and the BYOK Analyst.
- Live mode with an OpenRouter key: frugal polling (5/15/60 min or manual), 2-day merges,
  hidden-tab pause, 429 backoff and a daily request budget.
- Daily rankings refresh workflow, synthetic sample generator, encrypted key vault, CSV / SVG /
  PNG exports with the CC BY 4.0 citation, light and dark themes.
