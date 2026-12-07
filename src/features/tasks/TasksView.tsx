"use client";

import { useEffect, useMemo, useState } from "react";

import { ChartPanel } from "@/components/charts/ChartPanel";
import { TaskTreemap, macroFill } from "@/components/charts/TaskTreemap";
import { CompanyBadge } from "@/components/ui/CompanyBadge";
import { Notice } from "@/components/ui/Notice";
import { Segmented } from "@/components/ui/Segmented";
import { pct } from "@/lib/analytics/format";
import { indexModels } from "@/lib/data/normalize";
import {
  TASKS_CAVEAT,
  buildTaskView,
  leaderCounts,
  loadTasks,
  tasksCitation,
  type TaskMetric,
  type TasksSnapshot,
} from "@/lib/data/tasks";
import type { TableData } from "@/lib/viz/exporting";
import { companyColor } from "@/lib/viz/palette";
import { useDataStore } from "@/stores/dataStore";

let cache: Promise<TasksSnapshot> | null = null;
function loadOnce(): Promise<TasksSnapshot> {
  cache ??= loadTasks();
  cache.catch(() => {
    cache = null;
  });
  return cache;
}

function useTasks(): { data: TasksSnapshot | null; error: string | null } {
  const [data, setData] = useState<TasksSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadOnce()
      .then((d) => !cancelled && setData(d))
      .catch(
        (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Load failed"),
      );
    return () => {
      cancelled = true;
    };
  }, []);
  return { data, error };
}

const METRICS = [
  { value: "tokens", label: "Token share" },
  { value: "requests", label: "Request share" },
] as const;

const share1 = (v: number) => pct(v, 1);

export function TasksView() {
  const { data, error } = useTasks();
  const [metric, setMetric] = useState<TaskMetric>("tokens");
  const [selected, setSelected] = useState<string | null>(null);
  const models = useDataStore((s) => s.models);
  const catalogue = useMemo(() => indexModels(models), [models]);
  const view = useMemo(
    () => (data ? buildTaskView(data, metric, catalogue) : []),
    [data, metric, catalogue],
  );
  const tasks = useMemo(
    () => view.flatMap((g) => g.tasks).sort((a, b) => b.share - a.share),
    [view],
  );
  const wins = useMemo(() => leaderCounts(view), [view]);
  const current = tasks.find((t) => t.tag === selected) ?? tasks[0] ?? null;
  const metricLabel = metric === "tokens" ? "tokens" : "requests";

  if (error)
    return (
      <div className="container-page py-8">
        <Notice tone="danger" title="Task data could not be loaded" role="alert">
          {error} Try reloading the page.
        </Notice>
      </div>
    );
  if (!data)
    return (
      <div className="container-page space-y-6 py-8" aria-busy="true">
        <div className="skeleton h-24" />
        <div className="skeleton h-[480px]" />
      </div>
    );

  const cite = tasksCitation(data.meta);
  const table: TableData = {
    columns: [
      { key: "category", label: "Category" },
      { key: "task", label: "Task" },
      { key: "share", label: `Share of classified ${metricLabel}`, numeric: true },
      { key: "model", label: "Top model" },
      { key: "company", label: "Company" },
      { key: "modelShare", label: "Top model's share of task", numeric: true },
    ],
    rows: tasks.map((t) => ({
      category: t.macroLabel,
      task: t.name,
      share: share1(t.share),
      model: t.models[0]?.name ?? "–",
      company: t.models[0]?.company ?? "–",
      modelShare: t.models[0] ? share1(t.models[0].share) : "–",
    })),
  };
  const biggest = tasks[0];
  const leader = wins[0];

  return (
    <div className="container-page space-y-6 py-8">
      {data.meta.sample && (
        <Notice tone="warn" title="Sample task data, not real usage" role="note">
          This build has synthetic task shares. The daily refresh replaces them with
          OpenRouter&apos;s real task classifications.
        </Notice>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Last {data.meta.window_days} days, as of{" "}
          <span className="font-mono text-ink">{data.meta.as_of}</span> · {tasks.length} tasks
        </p>
        <Segmented
          label="Measure tasks by"
          options={METRICS}
          value={metric}
          onChange={(v) => setMetric(v)}
          size="sm"
        />
      </div>

      <dl className="grid gap-3 sm:grid-cols-3" data-testid="task-kpis">
        <div className="panel p-4">
          <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
            Biggest task
          </dt>
          <dd className="mt-1 text-lg font-semibold">{biggest?.name ?? "–"}</dd>
          <dd className="font-mono text-sm text-muted">
            {biggest ? `${share1(biggest.share)} of classified ${metricLabel}` : ""}
          </dd>
        </div>
        <div className="panel p-4">
          <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
            Leads the most tasks
          </dt>
          <dd className="mt-1 flex items-center gap-2 text-lg font-semibold">
            {leader && <CompanyBadge companyId={leader.companyId} size={20} />}
            {leader?.company ?? "–"}
          </dd>
          <dd className="font-mono text-sm text-muted">
            {leader ? `#1 in ${leader.wins} of ${tasks.length} tasks` : ""}
          </dd>
        </div>
        <div className="panel p-4">
          <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
            Biggest category
          </dt>
          <dd className="mt-1 text-lg font-semibold">{view[0]?.label ?? "–"}</dd>
          <dd className="font-mono text-sm text-muted">
            {view[0] ? `${share1(view[0].share)} of classified ${metricLabel}` : ""}
          </dd>
        </div>
      </dl>

      <ChartPanel
        title="Top models by task"
        subtitle={`Each task's area is its share of OpenRouter's classified ${metricLabel}; each tile names the task's leading model. Select a tile for its full model ranking.`}
        description={`Treemap of ${tasks.length} tasks in ${view.length} categories. Largest: ${biggest?.name ?? "none"} at ${biggest ? share1(biggest.share) : "0%"}.`}
        table={table}
        notes={[TASKS_CAVEAT]}
        citations={[cite]}
        testId="task-treemap"
        legend={
          <ul
            className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink"
            aria-label="Legend"
          >
            {view.map((g) => (
              <li key={g.key} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="inline-block size-2.5 rounded-[1px]"
                  style={{ backgroundColor: macroFill(g.key) }}
                />
                {g.label} <span className="font-mono text-muted">{share1(g.share)}</span>
              </li>
            ))}
          </ul>
        }
      >
        <TaskTreemap
          data={view}
          format={share1}
          metricLabel={metricLabel}
          selected={current?.tag ?? null}
          onSelect={setSelected}
        />
      </ChartPanel>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        {current && (
          <section
            aria-labelledby="task-detail-title"
            className="panel p-5"
            data-testid="task-detail"
          >
            <p className="font-mono text-[11px] tracking-wider text-muted uppercase">
              {current.macroLabel} · {share1(current.share)} of classified {metricLabel}
            </p>
            <h2 id="task-detail-title" className="mt-1 text-xl">
              {current.name}: top models
            </h2>
            {current.models.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No model breakdown published for this task.</p>
            ) : (
              <ol className="mt-4 space-y-3">
                {current.models.map((m, i) => (
                  <li key={m.id} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-2">
                    <span className="font-mono text-sm text-muted">{i + 1}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <CompanyBadge companyId={m.companyId} />
                        <span className="truncate font-medium">{m.name}</span>
                        <span className="truncate text-sm text-muted max-sm:hidden">
                          {m.company}
                        </span>
                      </span>
                      <span className="mt-1 block h-1.5 bg-surface-2" aria-hidden>
                        <span
                          className="block h-full"
                          style={{
                            width: `${Math.min(100, m.share * 100)}%`,
                            backgroundColor: companyColor(m.companyId),
                          }}
                        />
                      </span>
                    </span>
                    <span className="font-mono text-sm">{share1(m.share)}</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 text-xs text-muted">
              Shares are within this task and list the top models only, so they may not add up to
              100%.
            </p>
          </section>
        )}

        <section aria-labelledby="task-wins-title" className="panel p-5" data-testid="task-wins">
          <h2 id="task-wins-title" className="text-xl">
            Who leads the most tasks
          </h2>
          <p className="mt-1 text-sm text-muted">
            Companies by the number of tasks where one of their models is #1.
          </p>
          <ul className="mt-4 space-y-2.5">
            {wins.map((w) => (
              <li key={w.companyId} className="flex items-center gap-2">
                <CompanyBadge companyId={w.companyId} />
                <span className="min-w-0 flex-1 truncate">{w.company}</span>
                <span className="font-mono text-sm">
                  {w.wins} {w.wins === 1 ? "task" : "tasks"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Notice tone="info" title="What this shows" role="note">
        {TASKS_CAVEAT} OpenRouter labels a sample of requests by task; it publishes shares, not
        totals. See Methodology for how these differ from the token totals on other pages.
      </Notice>
    </div>
  );
}
