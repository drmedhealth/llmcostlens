# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `/compare`: 2 to 4 models with indexed growth, share, rank, live prices, 7-day averages, a
  seeded moving-block bootstrap 90% interval on 28-day growth and a deterministic verdict.
- `/lifecycle`: New / Rising / Sunsetting / Retired / Stable statuses from tested rules, feeds,
  swimlane timeline and launch/retire markers; badges in the models table, leaderboard and
  model detail.
- `/insights`: rolling-median + MAD robust anomalies, binary-segmentation + BIC changepoints,
  growth decomposition waterfall, launch cohorts, HHI / top-1 / top-3 / Gini over time.
- `/sources`: Vercel AI Gateway leaderboard data (CC BY 4.0, committed snapshots) beside
  OpenRouter, with divergence, daily Spearman rank agreement and spend vs token share.
- Daily Vercel refresh in the data workflow (runs with or without the OpenRouter secret).
- URL state (window, company, merge, models) on dashboard routes and a Copy link button.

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
