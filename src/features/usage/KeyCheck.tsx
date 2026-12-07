"use client";

import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { z } from "zod";

import { Notice } from "@/components/ui/Notice";
import { usd } from "@/lib/analytics/format";
import { loadApiKey } from "@/lib/crypto/keyStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** GET https://openrouter.ai/api/v1/key: spend for the key itself, in USD (documented fields). */
const KEY_URL = "https://openrouter.ai/api/v1/key";
const Num = z.number().nullable().optional();
const KeyInfoSchema = z.object({
  data: z
    .object({
      label: z.string().nullable().optional(),
      usage: Num,
      usage_daily: Num,
      usage_weekly: Num,
      usage_monthly: Num,
      limit: Num,
      limit_remaining: Num,
      byok_usage: Num,
      byok_usage_monthly: Num,
    })
    .loose(),
});
type KeyInfo = z.infer<typeof KeyInfoSchema>["data"];

export async function fetchKeyInfo(key: string, fetchImpl: typeof fetch = fetch): Promise<KeyInfo> {
  const res = await fetchImpl(KEY_URL, { headers: { Authorization: `Bearer ${key}` } });
  if (res.status === 401 || res.status === 403)
    throw new Error("OpenRouter did not accept that key. Check it and try again.");
  if (!res.ok) throw new Error(`OpenRouter answered ${res.status}. Try again in a minute.`);
  const parsed = KeyInfoSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("OpenRouter's answer was not in the expected format.");
  return parsed.data.data;
}

/**
 * Optional: an OpenRouter key's own spend (today, this week, this month, all time) and limit.
 * The key goes from this browser straight to OpenRouter and is not saved here.
 */
export function KeyCheck() {
  const [key, setKey] = useState("");
  const [info, setInfo] = useState<KeyInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hasSaved = useSettingsStore((s) => Boolean(s.storedKeys.openrouter));

  const run = async (value: string | null) => {
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      setInfo(await fetchKeyInfo(value.trim()));
    } catch (e) {
      setInfo(null);
      setError(e instanceof Error ? e.message : "Could not reach OpenRouter.");
    } finally {
      setBusy(false);
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(key);
    setKey("");
  };

  const rows: [string, number | null | undefined][] = info
    ? [
        ["Today (UTC)", info.usage_daily],
        ["This week (UTC, Mon–Sun)", info.usage_weekly],
        ["This month (UTC)", info.usage_monthly],
        ["All time", info.usage],
        ["Your own provider keys (BYOK), this month", info.byok_usage_monthly],
      ]
    : [];

  return (
    <section aria-labelledby="keycheck-title" className="panel p-5" data-testid="key-check">
      <h2 id="keycheck-title" className="flex items-center gap-2 text-xl">
        <KeyRound aria-hidden className="size-5 text-cyan" />
        Optional: check an OpenRouter key&apos;s spend
      </h2>
      <p className="mt-1 text-sm text-muted">
        Today, this week and this month for one key, straight from OpenRouter. The key is sent from
        this browser to openrouter.ai only, used once and not saved. Totals only: for spend by
        model, use the CSV export above.
      </p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
            OpenRouter API key
          </span>
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="input py-1.5 text-sm"
            placeholder="sk-or-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <button type="submit" className="btn-accent btn-sm" disabled={busy || key.trim() === ""}>
          {busy ? "Checking…" : "Check spend"}
        </button>
        {hasSaved && (
          <button
            type="button"
            className="btn-outline btn-sm"
            disabled={busy}
            onClick={() => void loadApiKey("openrouter").then(run)}
          >
            Use my saved key
          </button>
        )}
      </form>
      {error && (
        <Notice tone="danger" className="mt-3" role="alert">
          {error}
        </Notice>
      )}
      {info && (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="key-check-result">
          {rows.map(([label, value]) => (
            <div key={label} className="rounded-xs border border-line/40 p-3">
              <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</dt>
              <dd className="num mt-1 font-display text-xl font-semibold">
                {value == null ? "–" : usd(value)}
              </dd>
            </div>
          ))}
          <div className="rounded-xs border border-line/40 p-3">
            <dt className="font-mono text-[11px] tracking-wider text-muted uppercase">
              Spending limit left
            </dt>
            <dd className="num mt-1 font-display text-xl font-semibold">
              {info.limit == null
                ? "No limit set"
                : `${usd(info.limit_remaining)} of ${usd(info.limit)}`}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
