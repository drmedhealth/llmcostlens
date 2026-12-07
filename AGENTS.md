# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project

LLMCostLens: a static Next.js 16 export (React 19, Tailwind 4, framer-motion, R3F, d3, zod,
zustand). Browser-only analytics of OpenRouter token usage. No backend.

Read `node_modules/next/dist/docs/` before changing routing, metadata or export settings; this
Next version differs from older training data (for example `useSearchParams` needs a Suspense
boundary in a static export).

## Commands

- `npm run dev` (port 3701), `npm run build` (static export to `out/`, then the mandatory
  `postbuild` prefetch flattening), `npm run test:e2e` (Playwright on port 4701).
- Gate: `npm run lint && npm run typecheck && npm run format:check && npm test && npm run build && npm run test:e2e`.

## Map

- `src/lib/data`: schemas, OpenRouter client, normalisation (companies, names, families),
  live polling, citation, live model-catalogue cache, disclosures.
- `src/lib/analytics`: statistics (HHI, OLS log-linear trend, quantiles), series, lifecycle,
  cost, formatting, insights, analyst summary.
- `src/components/charts`: d3 maths with React SVG marks; `ChartPanel` adds table view, export
  and citation. `src/features/three`: R3F scenes, always dynamically imported.
- `scripts/`: `fetch-data.mjs` (rankings only), `generate-sample.mjs`, prefetch flattening.

## Rules

- Never commit OpenRouter's `/api/v1/models` catalogue or prices. Only CC BY rankings.
- Keep the CC BY citation on everything that shows or exports data.
- Numbers come from code; the AI only narrates the summary.
- Solid colours only (no `gradient` in `src`), WCAG 2.2 AA, reduced motion respected, a table
  view per chart, colour follows the company slot (`src/lib/viz/palette.ts`).
- TypeScript strict; no `any`, no `!`. Add tests with every rule or statistic you change.
