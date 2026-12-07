import { z } from "zod";

import { describeModel } from "./normalize";
import type { FetchLike } from "./openrouter";
import type { ModelRecord } from "./schemas";

/**
 * Third view of OpenRouter data: task classifications (CC BY 4.0), from
 * GET /api/v1/classifications/task?window=7d, refreshed daily by scripts/fetch-data.mjs into
 * public/data/tasks.json. Values are SHARES of OpenRouter's sampled, classified traffic over the
 * last 7 days: no absolute volumes and no spend.
 */
export const TASKS_PATH = "/data/tasks.json";

export const TASKS_CAVEAT =
  "Shares of OpenRouter's sampled traffic that its classifier could label, over the last 7 days; unlabelled traffic is excluded. These are shares of tokens or requests, not spend, and cover OpenRouter only.";

const Share = z.number().finite().min(0).max(1.0001);

export const TasksSnapshotSchema = z.object({
  meta: z
    .object({
      as_of: z.string().min(1),
      window_days: z.number().int().positive(),
      sample: z.boolean().optional(),
    })
    .loose(),
  macro_categories: z.array(
    z.object({
      key: z.string().min(1),
      label: z.string().min(1),
      usage_share: Share,
      token_share: Share,
    }),
  ),
  classifications: z
    .array(
      z.object({
        tag: z.string().min(1),
        display_name: z.string().min(1),
        macro_category: z.string().min(1),
        usage_share: Share,
        token_share: Share,
        models: z.array(
          z.object({ id: z.string().min(1), tag_usage_share: Share, tag_token_share: Share }),
        ),
      }),
    )
    .min(1),
  fetched_at: z.string().nullable().optional(),
});
export type TasksSnapshot = z.infer<typeof TasksSnapshotSchema>;

export function parseTasksSnapshot(input: unknown): TasksSnapshot {
  return TasksSnapshotSchema.parse(input);
}

export async function loadTasks(
  fetchImpl: FetchLike = (i, init) => fetch(i, init),
): Promise<TasksSnapshot> {
  const response = await fetchImpl(TASKS_PATH, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load ${TASKS_PATH} (${response.status}).`);
  const parsed = TasksSnapshotSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error(`${TASKS_PATH} is not in the expected format.`);
  return parsed.data;
}

/** Citation line named by OpenRouter for this endpoint, plus the licence. */
export function tasksCitation(meta: TasksSnapshot["meta"]): string {
  if (meta.sample)
    return "SAMPLE DATA: synthetic task shares for development, not real usage. Real data: OpenRouter (openrouter.ai/rankings), CC BY 4.0.";
  return `Source: OpenRouter (openrouter.ai/rankings), as of ${meta.as_of}. Licensed under CC BY 4.0.`;
}

export type TaskMetric = "tokens" | "requests";

export interface TaskModel {
  id: string;
  name: string;
  companyId: string;
  company: string;
  /** Share of this task (0..1) by the chosen metric. */
  share: number;
}

export interface TaskRow {
  tag: string;
  name: string;
  macro: string;
  macroLabel: string;
  /** Share of all classified traffic (0..1) by the chosen metric. */
  share: number;
  models: TaskModel[];
}

export interface MacroRow {
  key: string;
  label: string;
  share: number;
  tasks: TaskRow[];
}

const MACRO_ORDER = ["code", "data", "agent", "general"];

function titleCase(key: string): string {
  return key.replace(/[_-]+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/**
 * Groups tasks under their macro category for the treemap and tables. Model ids resolve through
 * the live catalogue when it has loaded (names), and fall back to slug prettifying otherwise.
 * Unknown macro categories still appear, labelled from their key.
 */
export function buildTaskView(
  snapshot: TasksSnapshot,
  metric: TaskMetric,
  catalogue: Map<string, ModelRecord>,
): MacroRow[] {
  const labels = new Map(snapshot.macro_categories.map((m) => [m.key, m.label]));
  const describe = (id: string) => {
    const info = describeModel(id, catalogue, true);
    return { key: info.key, name: info.name, companyId: info.companyId, company: info.company };
  };
  /** Dated releases of one model (e.g. two V4.1 Flash snapshots) merge into one row, as elsewhere. */
  const mergeModels = (models: TasksSnapshot["classifications"][number]["models"]): TaskModel[] => {
    const merged = new Map<string, TaskModel>();
    for (const m of models) {
      const share = metric === "tokens" ? m.tag_token_share : m.tag_usage_share;
      if (share <= 0) continue;
      const { key, ...info } = describe(m.id);
      const prev = merged.get(key);
      if (prev) prev.share += share;
      else merged.set(key, { id: key, ...info, share });
    }
    return [...merged.values()].sort((a, b) => b.share - a.share);
  };
  const groups = new Map<string, MacroRow>();
  for (const c of snapshot.classifications) {
    const share = metric === "tokens" ? c.token_share : c.usage_share;
    if (share <= 0) continue;
    const macroLabel = labels.get(c.macro_category) ?? titleCase(c.macro_category);
    const group = groups.get(c.macro_category) ?? {
      key: c.macro_category,
      label: macroLabel,
      share: 0,
      tasks: [],
    };
    group.share += share;
    group.tasks.push({
      tag: c.tag,
      name: c.display_name,
      macro: c.macro_category,
      macroLabel,
      share,
      models: mergeModels(c.models),
    });
    groups.set(c.macro_category, group);
  }
  const rank = (key: string) => {
    const i = MACRO_ORDER.indexOf(key);
    return i === -1 ? MACRO_ORDER.length : i;
  };
  return [...groups.values()]
    .map((g) => ({ ...g, tasks: g.tasks.sort((a, b) => b.share - a.share) }))
    .sort((a, b) => b.share - a.share || rank(a.key) - rank(b.key));
}

/** Overall top model per task: the model with the most leading positions across tasks. */
export function leaderCounts(
  view: readonly MacroRow[],
): { companyId: string; company: string; wins: number }[] {
  const counts = new Map<string, { companyId: string; company: string; wins: number }>();
  for (const g of view)
    for (const t of g.tasks) {
      const top = t.models[0];
      if (!top) continue;
      const entry = counts.get(top.companyId) ?? {
        companyId: top.companyId,
        company: top.company,
        wins: 0,
      };
      entry.wins += 1;
      counts.set(top.companyId, entry);
    }
  return [...counts.values()].sort((a, b) => b.wins - a.wins || a.company.localeCompare(b.company));
}
