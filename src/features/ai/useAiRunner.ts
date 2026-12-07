"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { createProvider } from "@/lib/ai";
import { isAbortError, missingKeyError, toErrorInfo, type ErrorInfo } from "@/lib/ai/errors";
import { PROVIDER_META } from "@/lib/ai/registry";
import type { ChatMessage } from "@/lib/ai/types";
import { loadApiKey } from "@/lib/crypto/keyStore";
import { useSettingsStore } from "@/stores/settingsStore";

export interface AiRun {
  status: "idle" | "connecting" | "streaming" | "done" | "error";
  text: string;
  error: ErrorInfo | null;
}

const IDLE: AiRun = { status: "idle", text: "", error: null };

/**
 * Streams a model response. The key is decrypted only for the duration of the call and never
 * kept in React state. Deltas are flushed at most once per animation frame.
 */
export function useAiRunner() {
  const controller = useRef<AbortController | null>(null);
  const [run, setRun] = useState<AiRun>(IDLE);

  useEffect(() => () => controller.current?.abort(), []);

  const cancel = useCallback(() => controller.current?.abort(), []);
  const reset = useCallback(() => setRun(IDLE), []);

  const start = useCallback(async (system: string, messages: ChatMessage[]) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setRun({ status: "connecting", text: "", error: null });

    let text = "";
    let frame = 0;
    const flush = () => {
      frame = 0;
      setRun({ status: "streaming", text, error: null });
    };

    try {
      const settings = useSettingsStore.getState();
      const id = settings.activeProvider;
      const meta = PROVIDER_META[id];
      const apiKey = meta.requiresKey ? await loadApiKey(id) : null;
      if (meta.requiresKey && !apiKey) throw missingKeyError(id);
      const provider = await createProvider({
        id,
        apiKey,
        model: settings.providers[id].model,
        baseUrl: settings.providers[id].baseUrl,
      });
      for await (const delta of provider.streamText({ system, messages, signal: abort.signal })) {
        text += delta;
        if (!frame) frame = requestAnimationFrame(flush);
      }
      if (frame) cancelAnimationFrame(frame);
      const cleaned = text.trim();
      if (!cleaned) throw new Error("The model returned an empty response. Try again.");
      setRun({ status: "done", text: cleaned, error: null });
    } catch (error) {
      if (frame) cancelAnimationFrame(frame);
      if (isAbortError(error) || abort.signal.aborted)
        setRun({ status: "idle", text, error: null });
      else setRun({ status: "error", text, error: toErrorInfo(error) });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }, []);

  return { run, start, cancel, reset };
}
