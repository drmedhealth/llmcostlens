"use client";

import { FlaskConical } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { usd } from "@/lib/analytics/format";
import { baseSlug, stripCompanyPrefix } from "@/lib/data/normalize";
import type { ModelRecord } from "@/lib/data/schemas";
import { listPrice, type UsageSummary } from "@/lib/usage/analyze";
import { BATCH_COMPANIES, simulate } from "@/lib/usage/insights";

function Slider({
  label,
  value,
  onChange,
  max = 100,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  max?: number;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</span>
        <span className="num font-semibold">{value}%</span>
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[rgb(var(--c-accent))]"
      />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

/**
 * What-if: move part of one model's traffic to another, cache more input, send some work as
 * batch, and see the monthly bill. Every lever is an estimate at list prices.
 */
export function Simulator({
  summary,
  catalogue,
  proven,
  promptShare,
}: {
  summary: UsageSummary;
  catalogue: readonly ModelRecord[];
  proven: ReadonlySet<string>;
  promptShare: number;
}) {
  const movable = summary.models.filter((m) => m.match && m.cost > 0);
  const [from, setFrom] = useState(movable[0]?.raw ?? "");
  const [toId, setToId] = useState("");
  const [share, setShare] = useState(50);
  const [cacheHit, setCacheHit] = useState(0);
  const [batch, setBatch] = useState(0);

  const source = summary.models.find((m) => m.raw === from);
  const p =
    source && source.promptTokens + source.completionTokens > 0
      ? source.promptTokens / (source.promptTokens + source.completionTokens)
      : promptShare;
  // Targets: widely used models (or the whole list if usage data is missing), cheapest first.
  const targets = useMemo(
    () =>
      catalogue
        .filter((m) => !/:free$/.test(m.id) && m.id !== source?.match?.id)
        .filter((m) => proven.size === 0 || proven.has(baseSlug(m.slug)))
        .map((m) => ({ m, price: listPrice(m, p) }))
        .filter((x): x is { m: ModelRecord; price: number } => x.price != null && x.price > 0)
        .sort((a, b) => a.price - b.price),
    [catalogue, proven, source, p],
  );
  const to = targets.find((t) => t.m.id === toId)?.m ?? null;
  const sim = useMemo(
    () =>
      simulate(
        summary,
        {
          moves: to && from ? [{ from, to, share: share / 100 }] : [],
          cacheHit: cacheHit / 100,
          batchShare: batch / 100,
        },
        promptShare,
      ),
    [summary, to, from, share, cacheHit, batch, promptShare],
  );
  const saving = sim.baseline - sim.projected;
  const hasBatch = summary.models.some((m) => BATCH_COMPANIES.has(m.companyId) && m.cost > 0);

  if (!summary.hasCost || movable.length === 0) return null;
  return (
    <section aria-labelledby="sim-title" className="panel p-5" data-testid="usage-simulator">
      <h2 id="sim-title" className="flex items-center gap-2 text-xl">
        <FlaskConical aria-hidden className="size-5 text-cyan" />
        What if…
      </h2>
      <p className="mt-1 text-sm text-muted">
        Try changes before making them. Each lever is applied to your current monthly rate at list
        prices and the effects are added, so combined levers are approximate.
      </p>
      <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
                Move traffic from
              </span>
              <select
                className="input py-1 text-sm"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setToId("");
                }}
              >
                {movable.map((m) => (
                  <option key={m.raw} value={m.raw}>
                    {m.name} ({usd(m.cost)})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-mono text-[11px] tracking-wider text-muted uppercase">To</span>
              <select
                className="input py-1 text-sm"
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                data-testid="sim-to"
              >
                <option value="">Choose a model…</option>
                {targets.map(({ m, price }) => (
                  <option key={m.id} value={m.id}>
                    {stripCompanyPrefix(m.name)} ({usd(price * 1e6)}/M)
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Slider label="Share of that model's traffic" value={share} onChange={setShare} />
          <Slider
            label="Input served from cache"
            value={cacheHit}
            onChange={setCacheHit}
            max={90}
            hint="Raises each model's cache hit rate to this level where cache prices are known."
          />
          {hasBatch && (
            <Slider
              label="Traffic sent as batch jobs"
              value={batch}
              onChange={setBatch}
              hint="Anthropic, OpenAI and Google bill batch at about half price; results arrive within hours."
            />
          )}
        </div>
        <div className="rounded-xs border border-line/40 p-4" aria-live="polite">
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">Today</dt>
              <dd className="num font-display text-xl font-semibold">{usd(sim.baseline)}/mo</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
                With changes
              </dt>
              <dd className="num font-display text-xl font-semibold" data-testid="sim-projected">
                {usd(sim.projected)}/mo
              </dd>
            </div>
          </dl>
          <p
            className={`mt-3 font-display text-2xl font-semibold ${saving > 0 ? "text-ok" : saving < 0 ? "text-danger" : ""}`}
            data-testid="sim-saving"
          >
            {saving >= 0 ? "Save " : "Costs "}
            {usd(Math.abs(saving))}/mo
            <span className="ml-2 text-sm font-normal text-muted">
              ({usd(Math.abs(saving) * 12)}/yr)
            </span>
          </p>
          {sim.lines.length > 0 ? (
            <ul className="mt-3 space-y-1 text-sm">
              {sim.lines.map((l) => (
                <li key={l.label} className="flex justify-between gap-3">
                  <span>{l.label}</span>
                  <span className="num font-mono">
                    {l.delta <= 0 ? "−" : "+"}
                    {usd(Math.abs(l.delta))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">Pick a model or move a slider to start.</p>
          )}
        </div>
      </div>
    </section>
  );
}
