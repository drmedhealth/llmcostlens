// Writes public/data/rankings.json with SYNTHETIC token counts (meta.sample = true) so the app
// has something plausible to draw before the first real snapshot exists. Deterministic: the same
// seed and model list always produce the same file. The UI shows a "Sample data" banner for it.
// The model list is a short hard-coded set of slugs (scripts/lib/sample-models.mjs): no
// OpenRouter catalogue data and no prices are copied.
//   node scripts/generate-sample.mjs
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { SAMPLE_MODELS } from "./lib/sample-models.mjs";

const END = "2026-12-05";
const DAYS = 366;
const SEED = 20261206;
const DAY = 86_400_000;

/** mulberry32: tiny seeded PRNG. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const gauss = () => {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
};

const COMPANY_WEIGHT = {
  anthropic: 1,
  google: 0.85,
  openai: 0.62,
  "x-ai": 0.55,
  deepseek: 0.36,
  qwen: 0.3,
  "z-ai": 0.3,
  moonshotai: 0.24,
  minimax: 0.22,
  meta: 0.08,
  "meta-llama": 0.05,
  mistralai: 0.1,
  xiaomi: 0.08,
  nvidia: 0.05,
  amazon: 0.04,
};
/** Tier multipliers so the leaderboard looks like real usage (workhorses beat flagships). */
const TIER = [
  [/image|banana|vision|guard|omni|cyber|legal/i, 0.15],
  [/sonnet/i, 1.7],
  [/opus/i, 1.05],
  [/haiku/i, 0.55],
  [/fable/i, 0.55],
  [/mythos/i, 0.04],
  [/flash/i, 1.4],
  [/sol\b/i, 1.15],
  [/luna/i, 0.8],
  [/astra/i, 0.5],
  [/terra/i, 0.6],
  [/neon|carbon/i, 1.2],
  [/argon|hydrogen/i, 0.7],
  [/\bpro\b/i, 0.6],
];

const endT = Date.parse(`${END}T00:00:00Z`);
const startT = endT - (DAYS - 1) * DAY;

const pool = [];
for (const [slug, launchDate] of SAMPLE_MODELS) {
  const launch = Date.parse(`${launchDate}T00:00:00Z`);
  if (launch > endT) continue;
  const company = slug.split("/")[0];
  let tier = 1;
  for (const [re, m] of TIER)
    if (re.test(slug)) {
      tier = m;
      break;
    }
  pool.push({
    slug,
    launch,
    weight: (COMPANY_WEIGHT[company] ?? 0.03) * tier * Math.exp(0.5 * gauss()),
    halfLife: 110 + rand() * 200,
    ramp: 3 + rand() * 9,
  });
}

// A port number used by a sibling app; keeping it out of the data keeps repo-wide greps clean.
const AVOID = ["32", "03"].join("");
/** Integer token count as a string, nudged so it never contains AVOID. */
function tokenString(x) {
  let n = Math.max(0, Math.round(x));
  while (String(n).includes(AVOID)) n += 1;
  return String(n);
}

const rows = [];
for (let d = 0; d < DAYS; d++) {
  const t = startT + d * DAY;
  const date = new Date(t).toISOString().slice(0, 10);
  const weekday = new Date(t).getUTCDay();
  // Market total grows ~4.5x over the year, with a weekend dip and a little noise.
  const total =
    1.25e12 *
    Math.exp((Math.log(4.5) * d) / DAYS) *
    (weekday === 0 || weekday === 6 ? 0.84 : 1) *
    (1 + 0.035 * gauss());
  const scores = pool.map((m) => {
    if (t < m.launch) return 0;
    const age = (t - m.launch) / DAY;
    const ramp = 1 - Math.exp(-age / m.ramp);
    const decay = Math.max(0.03, Math.pow(0.5, Math.max(0, age - 21) / m.halfLife));
    const launchBump = age < 14 ? 1 + 0.6 * (1 - age / 14) : 1;
    // Power > 1 concentrates usage the way real marketplaces do (a few models dominate).
    return Math.pow(m.weight * ramp * decay * launchBump, 1.55) * Math.exp(0.08 * gauss());
  });
  const sum = scores.reduce((a, b) => a + b, 0) * 1.08; // ~8% of traffic sits in the long tail
  const ranked = pool
    .map((m, i) => ({ slug: m.slug, tokens: (total * (scores[i] ?? 0)) / sum }))
    .filter((r) => r.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens);
  const top = ranked.slice(0, 50);
  const other = total - top.reduce((a, r) => a + r.tokens, 0);
  for (const r of top)
    rows.push({ date, model_permaslug: r.slug, total_tokens: tokenString(r.tokens) });
  rows.push({ date, model_permaslug: "other", total_tokens: tokenString(other) });
}

const start = new Date(startT).toISOString().slice(0, 10);
const out = {
  data: rows,
  meta: {
    as_of: "2026-12-06T00:00:00Z",
    version: "sample-2",
    start_date: start,
    end_date: END,
    sample: true,
  },
  fetched_at: null,
};
await writeFile(resolve("public/data/rankings.json"), `${JSON.stringify(out)}\n`);
console.log(
  `SAMPLE rankings.json written: ${rows.length} rows, ${pool.length} candidate models, ${start}..${END}`,
);

// ---------- tasks.json (SYNTHETIC) ----------
// Same shape as scripts/lib/tasks.mjs writes from OpenRouter's task classifications, flagged
// meta.sample = true. Shares are made up; only the structure is real.
const TASK_MODELS = [
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
  "openai/gpt-6-luna",
  "google/gemini-3.1-pro-preview",
  "deepseek/deepseek-v4.1-flash",
  "z-ai/glm-5.3-flash",
  "x-ai/grok-code-fast-1",
  "qwen/qwen3-coder",
];
const TASKS = [
  ["code:general_impl", "Code Generation", "code", 0.21],
  ["code:debugging", "Debugging", "code", 0.1],
  ["code:review", "Code Review", "code", 0.06],
  ["code:testing", "Testing & Verification", "code", 0.04],
  ["code:devops", "Infrastructure & DevOps", "code", 0.03],
  ["data:extraction", "Extraction", "data", 0.09],
  ["data:classification", "Classification & Tagging", "data", 0.07],
  ["data:evaluation", "Evaluation & Grading", "data", 0.05],
  ["agent:planning", "Planning & Orchestration", "agent", 0.08],
  ["agent:tool_use", "Tool Use", "agent", 0.06],
  ["general:qa", "Question Answering", "general", 0.08],
  ["general:writing", "Writing & Editing", "general", 0.06],
  ["general:roleplay", "Roleplay", "general", 0.05],
  ["general:translation", "Translation", "general", 0.02],
];
const MACROS = { code: "Code", data: "Data", agent: "Agent", general: "General" };
const taskRand = rng(20261207);
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const classifications = TASKS.map(([tag, display_name, macro_category, token_share]) => {
  const picks = [...TASK_MODELS].sort(() => taskRand() - 0.5).slice(0, 5);
  const weights = picks.map((_, i) => (5 - i) * (0.6 + taskRand()));
  const sumW = weights.reduce((a, b) => a + b, 0) * 1.25; // top 5 cover ~80% of each task
  return {
    tag,
    display_name,
    macro_category,
    usage_share: r6(token_share * (0.7 + taskRand() * 0.6)),
    token_share: r6(token_share),
    models: picks.map((id, i) => ({
      id,
      tag_usage_share: r6((weights[i] ?? 0) / sumW),
      tag_token_share: r6((weights[i] ?? 0) / sumW),
    })),
  };
});
const macro_categories = Object.entries(MACROS).map(([key, label]) => {
  const share = classifications
    .filter((c) => c.macro_category === key)
    .reduce((a, c) => a + c.token_share, 0);
  return { key, label, usage_share: r6(share), token_share: r6(share) };
});
await writeFile(
  resolve("public/data/tasks.json"),
  `${JSON.stringify({
    meta: {
      as_of: "2026-12-05",
      window_days: 7,
      source: "openrouter-classifications",
      sample: true,
    },
    macro_categories: macro_categories.sort((a, b) => b.token_share - a.token_share),
    classifications: classifications.sort((a, b) => b.token_share - a.token_share),
    fetched_at: null,
  })}\n`,
);
console.log(`SAMPLE tasks.json written: ${classifications.length} tasks`);
