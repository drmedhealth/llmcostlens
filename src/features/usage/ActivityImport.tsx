"use client";

import { CloudDownload, TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Notice } from "@/components/ui/Notice";

/** GET https://openrouter.ai/api/v1/activity: last 30 UTC days by date, model and provider. */
export const ACTIVITY_URL = "https://openrouter.ai/api/v1/activity";

export async function fetchActivity(key: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(ACTIVITY_URL, { headers: { Authorization: `Bearer ${key}` } });
  if (res.status === 401)
    throw new Error("OpenRouter did not accept that key. Check it and try again.");
  if (res.status === 403)
    throw new Error(
      "That key cannot read activity. Activity needs a management key (a normal API key only works in the spend check below).",
    );
  if (!res.ok) throw new Error(`OpenRouter answered ${res.status}. Try again in a minute.`);
  return res.text();
}

/**
 * Imports the account's last 30 days straight from OpenRouter, so no file is needed. The key goes
 * from this browser to openrouter.ai only, is used once and is cleared from the field.
 */
export function ActivityImport({ onLoad }: { onLoad: (name: string, text: string) => void }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const value = key.trim();
    setKey("");
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      onLoad("OpenRouter activity, last 30 days", await fetchActivity(value));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach OpenRouter.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="mt-4 rounded-xs border border-line/40 p-4" data-testid="activity-import">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <CloudDownload aria-hidden className="size-4 text-cyan" />
        Or import the last 30 days straight from OpenRouter
      </summary>
      <p className="mt-2 text-sm text-muted">
        Reads your account&apos;s activity by day, model and provider (with cached and reasoning
        tokens). This needs a <strong className="text-ink">management key</strong>, created in
        OpenRouter&apos;s settings under Management keys.
      </p>
      <p className="mt-2 flex items-start gap-2 text-sm">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
        <span>
          A management key can create and delete API keys. It is sent from this browser to
          openrouter.ai only, used once and not saved. Delete the key in OpenRouter afterwards if
          you made it just for this.
        </span>
      </p>
      <form onSubmit={(e) => void onSubmit(e)} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="font-mono text-[11px] tracking-wider text-muted uppercase">
            OpenRouter management key
          </span>
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="input py-1.5 text-sm"
            placeholder="sk-or-v1-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <button type="submit" className="btn-accent btn-sm" disabled={busy || key.trim() === ""}>
          {busy ? "Importing…" : "Import activity"}
        </button>
      </form>
      {error && (
        <Notice tone="danger" className="mt-3" role="alert">
          {error}
        </Notice>
      )}
    </details>
  );
}
