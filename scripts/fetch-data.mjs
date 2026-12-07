// Refreshes public/data/rankings.json from OpenRouter's rankings Data API (last 366 days), and
// public/data/tasks.json from its task-classification endpoint (last 7 days, shares only).
//   OPENROUTER_API_KEY=... node scripts/fetch-data.mjs
// Rankings data: OpenRouter, CC BY 4.0. The `meta` block is kept verbatim for attribution.
// Only the CC BY rankings are stored. The model catalogue (names, prices) is NOT redistributed:
// browsers look it up live from OpenRouter's public API.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { contentChanged, parseRankings, rankingsUrl, rankingsWindow } from "./lib/refresh.mjs";
import { TASKS_URL, parseTasks } from "./lib/tasks.mjs";

const dataDir = resolve(process.cwd(), "public", "data");
const UA = { "User-Agent": "llmcostlens-data-refresh", Accept: "application/json" };

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { ...UA, ...headers } });
  if (!res.ok) throw new Error(`${url.split("?")[0]} -> HTTP ${res.status}`);
  return res.json();
}

async function refreshRankings(key) {
  const file = resolve(dataDir, "rankings.json");
  // Complete UTC days only: the window ends yesterday and any row dated today is dropped.
  const window = rankingsWindow();
  const body = await getJson(rankingsUrl(window), { Authorization: `Bearer ${key}` });
  const parsed = parseRankings(body, { before: window.today });
  if (parsed.data.length === 0)
    throw new Error("Rankings response had no rows; keeping the old file.");
  const next = { ...parsed, fetched_at: new Date().toISOString() };
  if (!contentChanged(await readJson(file), next)) {
    console.log("rankings.json unchanged");
    return;
  }
  await writeFile(file, `${JSON.stringify(next)}\n`);
  console.log(
    `rankings.json written (${parsed.data.length} rows, ${window.start}..${window.end}, as of ${parsed.meta.as_of})`,
  );
}

async function refreshTasks(key) {
  const file = resolve(dataDir, "tasks.json");
  const next = { ...parseTasks(await getJson(TASKS_URL, { Authorization: `Bearer ${key}` })) };
  if (!contentChanged(await readJson(file), next, "classifications")) {
    console.log("tasks.json unchanged");
    return;
  }
  await writeFile(
    file,
    `${JSON.stringify({ ...next, fetched_at: new Date().toISOString() })}
`,
  );
  console.log(
    `tasks.json written (${next.classifications.length} tasks, ${next.meta.window_days}-day window, as of ${next.meta.as_of})`,
  );
}

const key = process.env.OPENROUTER_API_KEY?.trim();
if (key) {
  await refreshRankings(key);
  // The task view is secondary: a failure here keeps the previous tasks.json and never blocks
  // the rankings refresh above.
  try {
    await refreshTasks(key);
  } catch (error) {
    console.warn(
      `::warning title=Task data not refreshed::${error instanceof Error ? error.message : error}`,
    );
  }
} else console.log("OPENROUTER_API_KEY not set: rankings.json left untouched.");
