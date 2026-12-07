// Refreshes public/data/vercel-labs.json and public/data/vercel-models.json from the Vercel AI
// Gateway leaderboard export (no key, CC BY 4.0). The export has no CORS headers, so browsers
// cannot read it: it is fetched here at build/refresh time and committed with its licence notice.
//   node scripts/fetch-vercel.mjs
// © 2026 Vercel. "AI Gateway Leaderboard Data" is licensed under CC BY 4.0.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import {
  VERCEL_DATASETS,
  VERCEL_EARLIEST,
  exportUrl,
  isoDate,
  mergeVercelRows,
  pageRanges,
  parseVercelPage,
  vercelChanged,
  vercelSnapshot,
} from "./lib/vercel.mjs";

const dataDir = resolve(process.cwd(), "public", "data");
const HEADERS = { "User-Agent": "llmcostlens-data-refresh", Accept: "application/json" };

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: HEADERS });
    if (res.ok) return res.json();
    if (attempt >= 3 || (res.status < 500 && res.status !== 429))
      throw new Error(`${url.split("?")[0]} -> HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

async function refresh(dataset) {
  const file = resolve(dataDir, `vercel-${dataset}.json`);
  // Complete UTC days only: today is still in progress, so the range ends yesterday.
  const today = isoDate(Date.now());
  const to = isoDate(Date.now() - 86_400_000);
  const pages = [];
  let license = "";
  let licenseUrl = "";
  for (const range of pageRanges(VERCEL_EARLIEST, to)) {
    const page = parseVercelPage(await getJson(exportUrl(dataset, range)), dataset);
    license = page.license;
    licenseUrl = page.license_url;
    pages.push(page.rows);
  }
  const rows = mergeVercelRows(pages).filter((r) => r.date < today);
  if (rows.length === 0) throw new Error(`Vercel ${dataset}: no rows; keeping the old file.`);
  const next = vercelSnapshot({
    dataset,
    rows,
    license,
    license_url: licenseUrl,
    from: VERCEL_EARLIEST,
    to,
    fetchedAt: new Date().toISOString(),
  });
  if (!vercelChanged(await readJson(file), next)) {
    console.log(`vercel-${dataset}.json unchanged`);
    return;
  }
  await writeFile(file, `${JSON.stringify(next)}\n`);
  console.log(
    `vercel-${dataset}.json written (${rows.length} rows, ${next.meta.start_date}..${next.meta.end_date}, ${license})`,
  );
}

for (const dataset of VERCEL_DATASETS) await refresh(dataset);
