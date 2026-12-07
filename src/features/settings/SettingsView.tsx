"use client";

import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Radio,
  RefreshCw,
  PlugZap,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Notice } from "@/components/ui/Notice";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { DAILY_AUTO_LIMIT, LIVE_INTERVALS, type LiveInterval } from "@/lib/data/live";
import { useDataStore } from "@/stores/dataStore";
import { useIsClient } from "@/hooks/useIsClient";
import { createProvider } from "@/lib/ai";
import { toErrorInfo, type ErrorInfo } from "@/lib/ai/errors";
import { PROVIDER_IDS, type ProviderId } from "@/lib/ai/ids";
import { PROVIDER_META } from "@/lib/ai/registry";
import { isSecureStorageAvailable, loadApiKey } from "@/lib/crypto/keyStore";
import { cn } from "@/lib/utils/cn";
import { useSettingsStore } from "@/stores/settingsStore";

const CUSTOM = "__custom__";

function ProviderSection() {
  const active = useSettingsStore((s) => s.activeProvider);
  const setActive = useSettingsStore((s) => s.setActiveProvider);
  const config = useSettingsStore((s) => s.providers[s.activeProvider]);
  const update = useSettingsStore((s) => s.updateProviderConfig);
  const storedKeys = useSettingsStore((s) => s.storedKeys);
  const storeKey = useSettingsStore((s) => s.storeKey);
  const forgetKey = useSettingsStore((s) => s.forgetKey);
  const meta = PROVIDER_META[active];

  const [keyInput, setKeyInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<
    { ok: true } | { ok: false; error: ErrorInfo } | null
  >(null);
  const known = meta.modelOptions.some((m) => m.id === config.model);
  const [customModel, setCustomModel] = useState(!known);

  const hasKey = Boolean(storedKeys[active]);
  // Assume available while prerendering so server and first client render match.
  const isClient = useIsClient();
  const secure = !isClient || isSecureStorageAvailable();

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const apiKey = meta.requiresKey ? await loadApiKey(active) : null;
      const provider = await createProvider({
        id: active,
        apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
      });
      await provider.testConnection(AbortSignal.timeout(20_000));
      setTestResult({ ok: true });
    } catch (error) {
      setTestResult({ ok: false, error: toErrorInfo(error) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section aria-labelledby="provider-title" className="panel p-6">
      <h2 id="provider-title" className="flex items-center gap-2 text-2xl">
        <KeyRound aria-hidden className="size-6 text-cyan" /> AI provider for the analyst
      </h2>
      <p className="mt-2 text-muted">
        Used only to narrate the analyst summary. Requests go straight from this browser to the
        provider. There is no LLMCostLens server.
      </p>

      <fieldset className="mt-6">
        <legend className="label">Provider</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {PROVIDER_IDS.map((id) => {
            const m = PROVIDER_META[id];
            const checked = id === active;
            return (
              <label
                key={id}
                className={cn(
                  "relative flex cursor-pointer flex-col rounded-sm border p-4 transition",
                  checked
                    ? "border-ink bg-surface-2 ring-1 ring-ink"
                    : "border-line/35 bg-surface hover:border-ink/50",
                )}
              >
                <input
                  type="radio"
                  name="provider"
                  value={id}
                  checked={checked}
                  onChange={() => {
                    setActive(id as ProviderId);
                    setTestResult(null);
                    setKeyInput("");
                    setCustomModel(
                      !PROVIDER_META[id].modelOptions.some(
                        (o) => o.id === useSettingsStore.getState().providers[id].model,
                      ),
                    );
                  }}
                  className="sr-only"
                />
                <span className="flex items-center justify-between gap-2 font-display font-bold">
                  {m.label}
                  {storedKeys[id] && (
                    <CheckCircle2 aria-label="key saved" className="size-4 text-ok" />
                  )}
                  {!m.requiresKey && (
                    <span className="rounded-xs bg-ok-soft px-2 py-0.5 text-[11px] whitespace-nowrap text-ok">
                      no key
                    </span>
                  )}
                </span>
                <span className="mt-1 text-xs text-muted">{m.note}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="model" className="label">
            Model
          </label>
          <select
            id="model"
            className="input"
            value={customModel ? CUSTOM : config.model}
            onChange={(e) => {
              if (e.target.value === CUSTOM) setCustomModel(true);
              else {
                setCustomModel(false);
                update(active, { model: e.target.value });
              }
            }}
          >
            {meta.modelOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id} · {m.note}
              </option>
            ))}
            <option value={CUSTOM}>Custom model…</option>
          </select>
          {customModel && (
            <input
              aria-label="Custom model ID"
              className="input mt-2 font-mono text-sm"
              value={config.model}
              onChange={(e) => update(active, { model: e.target.value })}
              placeholder={meta.defaultModel}
            />
          )}
        </div>
        {active === "ollama" && (
          <div>
            <label htmlFor="base-url" className="label">
              Ollama URL
            </label>
            <input
              id="base-url"
              className="input font-mono text-sm"
              value={config.baseUrl ?? ""}
              onChange={(e) => update(active, { baseUrl: e.target.value })}
              placeholder="http://localhost:11434"
            />
            <p className="mt-1.5 text-xs text-muted">
              Start Ollama with <code className="font-mono">OLLAMA_ORIGINS</code> set to this site’s
              address so the browser may call it.
            </p>
          </div>
        )}
      </div>

      {meta.requiresKey && (
        <div className="mt-6">
          <label htmlFor="api-key" className="label">
            {meta.label} API key{" "}
            {hasKey && <span className="ml-1 text-ok">· saved, encrypted</span>}
          </label>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!keyInput.trim()) return;
              try {
                await storeKey(active, keyInput);
                setKeyInput("");
                setTestResult(null);
                toast.success("Key encrypted and saved on this device");
              } catch {
                toast.error("Could not save the key in this browser.");
              }
            }}
          >
            <input
              id="api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="input font-mono text-sm"
              placeholder={hasKey ? "•••••••••• (enter a new key to replace)" : meta.keyPlaceholder}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              disabled={!secure}
            />
            <button type="submit" className="btn-accent shrink-0" disabled={!keyInput.trim()}>
              Save key
            </button>
          </form>
          {meta.keyUrl && (
            <a
              href={meta.keyUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold"
            >
              Get a {meta.label} key <ExternalLink aria-hidden className="size-3.5" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
          {!secure && (
            <Notice tone="warn" className="mt-3" title="Secure storage is unavailable">
              This browser blocks IndexedDB or Web Crypto (private mode can do this), so keys can’t
              be saved.
            </Notice>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-outline"
          onClick={() => void test()}
          disabled={testing || (meta.requiresKey && !hasKey)}
        >
          {testing ? (
            <Loader2 aria-hidden className="size-4 animate-spin" />
          ) : (
            <PlugZap aria-hidden className="size-4" />
          )}
          Test connection
        </button>
        {hasKey && (
          <button
            type="button"
            className="btn-ghost"
            onClick={async () => {
              await forgetKey(active);
              setTestResult(null);
              toast.success(`${meta.label} key removed`);
            }}
          >
            <Trash2 aria-hidden className="size-4" /> Remove key
          </button>
        )}
      </div>
      <div aria-live="polite" className="mt-3">
        {testResult?.ok && (
          <Notice tone="ok" title="Connected">
            {meta.label} accepted the request for <span className="font-mono">{config.model}</span>.
          </Notice>
        )}
        {testResult && !testResult.ok && (
          <Notice tone="danger" title={testResult.error.message}>
            {testResult.error.hint}
          </Notice>
        )}
      </div>
    </section>
  );
}

const INTERVAL_LABELS: Record<LiveInterval, string> = {
  "5": "5 min",
  "15": "15 min",
  "60": "60 min",
  manual: "Manual",
};

function LiveDataSection() {
  const hasKey = useSettingsStore((s) => Boolean(s.storedKeys.openrouter));
  const storeKey = useSettingsStore((s) => s.storeKey);
  const forgetKey = useSettingsStore((s) => s.forgetKey);
  const interval = useSettingsStore((s) => s.liveInterval);
  const setInterval = useSettingsStore((s) => s.setLiveInterval);
  const live = useDataStore((s) => s.live);
  const refreshNow = useDataStore((s) => s.refreshNow);
  const [keyInput, setKeyInput] = useState("");
  const [busy, setBusy] = useState(false);
  const isClient = useIsClient();
  const secure = !isClient || isSecureStorageAvailable();

  return (
    <section
      id="live"
      aria-labelledby="live-title"
      className="panel space-y-5 p-6"
      data-testid="live-settings"
    >
      <h2 id="live-title" className="flex items-center gap-2 text-2xl">
        <Radio aria-hidden className="size-6 text-accent-text" /> Live data
      </h2>
      <p className="text-sm text-muted">
        Without a key you see the snapshot shipped with the site (refreshed daily). With an
        OpenRouter key, this browser fetches the rankings itself: a full year once, then only the
        last two days on each refresh. The key is encrypted on this device and sent only to
        openrouter.ai.
      </p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!keyInput.trim()) return;
          try {
            await storeKey("openrouter", keyInput.trim());
            setKeyInput("");
            toast.success("OpenRouter key saved. Live mode is on.");
          } catch {
            toast.error("Could not save the key in this browser.");
          }
        }}
      >
        <label htmlFor="openrouter-key" className="sr-only">
          OpenRouter API key
        </label>
        <input
          id="openrouter-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          className="input font-mono text-sm"
          placeholder={hasKey ? "•••••••••• (enter a new key to replace)" : "sk-or-…"}
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          disabled={!secure}
        />
        <button type="submit" className="btn-accent shrink-0" disabled={!keyInput.trim()}>
          Save OpenRouter key
        </button>
      </form>
      <div>
        <p className="label">Refresh interval</p>
        <Segmented
          label="Live refresh interval"
          size="sm"
          value={interval}
          onChange={setInterval}
          options={LIVE_INTERVALS.map((v) => ({ value: v, label: INTERVAL_LABELS[v] }))}
        />
        <p className="mt-1.5 text-xs text-muted">
          OpenRouter allows 500 Data API requests a day per account, shared with anything else using
          that account. Auto-refresh pauses while the tab is hidden, backs off when rate limited,
          and stops for the day at {DAILY_AUTO_LIMIT} requests from this browser.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-sm border border-line/35 p-3">
          <dt className="label">Requests today (UTC)</dt>
          <dd className="num text-lg" data-testid="requests-today">
            {live.requestsToday} / {DAILY_AUTO_LIMIT}
          </dd>
        </div>
        <div className="rounded-sm border border-line/35 p-3">
          <dt className="label">Status</dt>
          <dd className="num text-lg" data-testid="live-status">
            {hasKey ? live.status : "off"}
          </dd>
        </div>
      </dl>
      {live.error && hasKey && (
        <Notice tone="danger" title="Live data problem" role="alert">
          {live.error}
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-outline"
          disabled={!hasKey || !refreshNow || busy}
          onClick={async () => {
            if (!refreshNow) return;
            setBusy(true);
            await refreshNow();
            setBusy(false);
          }}
        >
          <RefreshCw aria-hidden className={cn("size-4", busy && "animate-spin")} /> Refresh now
          (full year)
        </button>
        {hasKey && (
          <button
            type="button"
            className="btn-ghost"
            onClick={async () => {
              await forgetKey("openrouter");
              toast.success("OpenRouter key removed. Back to the snapshot.");
            }}
          >
            <Trash2 aria-hidden className="size-4" /> Remove OpenRouter key
          </button>
        )}
      </div>
    </section>
  );
}

export function SettingsView() {
  const quality = useSettingsStore((s) => s.sceneQuality);
  const setQuality = useSettingsStore((s) => s.setSceneQuality);
  const merge = useSettingsStore((s) => s.mergeVariants);
  const setMerge = useSettingsStore((s) => s.setMergeVariants);
  const p = useSettingsStore((s) => s.promptShare);
  const setP = useSettingsStore((s) => s.setPromptShare);
  const clearAllKeys = useSettingsStore((s) => s.clearAllKeys);

  return (
    <div className="container-page grid gap-6 py-12 lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-6">
        <LiveDataSection />
        <ProviderSection />
      </div>
      <div className="space-y-6">
        <section aria-labelledby="prefs-title" className="panel space-y-6 p-6">
          <h2 id="prefs-title" className="text-2xl">
            Preferences
          </h2>
          <div>
            <p className="label">3D scenes</p>
            <Segmented
              label="3D scene quality"
              size="sm"
              value={quality}
              onChange={setQuality}
              options={[
                { value: "high", label: "High" },
                { value: "low", label: "Low" },
                { value: "off", label: "Off (2D)" },
              ]}
            />
            <p className="mt-1.5 text-xs text-muted">
              Always off when your system asks for reduced motion.
            </p>
          </div>
          <Switch
            id="merge-variants"
            checked={merge}
            onChange={setMerge}
            label="Merge model variants"
            description="Fold dated snapshots and :free / :thinking variants into one model."
          />
          <div>
            <label htmlFor="settings-p" className="label">
              Prompt share for spend estimates: {Math.round(p * 100)}%
            </label>
            <input
              id="settings-p"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={p}
              onChange={(e) => setP(Number(e.target.value))}
              className="w-full accent-[rgb(var(--c-accent-text))]"
            />
          </div>
        </section>

        <section aria-labelledby="danger-title" className="panel space-y-3 p-6">
          <h2 id="danger-title" className="flex items-center gap-2 text-2xl">
            <ShieldCheck aria-hidden className="size-6 text-danger" /> Keys
          </h2>
          <p className="text-sm text-muted">
            Keys are encrypted with AES-GCM using a device key that this browser cannot export.
            Clearing destroys that device key, so old ciphertext can never be decrypted.
          </p>
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={async () => {
              if (!window.confirm("Remove every saved API key from this device?")) return;
              await clearAllKeys();
              toast.success("All keys removed");
            }}
          >
            <Trash2 aria-hidden className="size-4" /> Remove all keys
          </button>
        </section>
      </div>
    </div>
  );
}
