# Contributing to LLMCostLens

Thanks for helping. Issues and pull requests are welcome.

## Setup

```bash
npm ci
npm run dev   # http://localhost:3701
```

## Before you open a pull request

```bash
npm run lint && npm run typecheck && npm run format:check && npm test && npm run build && npm run test:e2e
```

All must pass with zero warnings. E2E tests run against the static export on port 4701 and mock
every external request.

## Ground rules

- **Browser only.** No backend, no analytics, no accounts. Keys stay in the encrypted vault.
- **Data licences.** Only OpenRouter's CC BY 4.0 rankings may be committed. Never commit the
  `/api/v1/models` catalogue (names, prices): it is looked up live. Keep the citation on every
  chart and export.
- **Numbers come from code.** The AI analyst only narrates a computed summary.
- **Never hard-code the model list.** Add company labels or family rules in
  `src/lib/data/normalize.ts`, with a test.
- **Disclosures** go in `src/data/disclosures.json` with a scope and a primary source; only
  `verified: true` entries are shown.
- **Design.** Solid colours only (CI greps for `gradient` in `src`), WCAG 2.2 AA, light and dark,
  reduced-motion safe, a table view for every chart.
- TypeScript strict, no `any`, no non-null `!`. Prettier at 100 columns.
