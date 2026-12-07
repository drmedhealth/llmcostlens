import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { z } from "zod";

import {
  PROVIDER_IDS,
  ProviderConfigSchema,
  ProviderIdSchema,
  type ProviderConfig,
  type ProviderId,
} from "@/lib/ai/ids";
import { DEFAULT_PROVIDER, PROVIDER_META, defaultProviderConfig } from "@/lib/ai/registry";
import {
  clearAllApiKeys,
  isSecureStorageAvailable,
  listStoredProviders,
  removeApiKey,
  saveApiKey,
} from "@/lib/crypto/keyStore";
import { DEFAULT_LIVE_INTERVAL, LiveIntervalSchema, type LiveInterval } from "@/lib/data/live";
import { DEFAULT_PROMPT_SHARE, clampShare } from "@/lib/analytics/cost";

type ProviderConfigs = Record<ProviderId, ProviderConfig>;

function defaultConfigs(): ProviderConfigs {
  return Object.fromEntries(
    PROVIDER_IDS.map((id) => [id, defaultProviderConfig(id)]),
  ) as ProviderConfigs;
}

export const SceneQualitySchema = z.enum(["high", "low", "off"]);
export type SceneQuality = z.infer<typeof SceneQualitySchema>;

/** "1" = the latest complete day (OpenRouter publishes one total per UTC day). */
export const WINDOW_CHOICES = ["1", "7", "30", "90", "365", "all"] as const;
export const DEFAULT_WINDOW: WindowChoice = "1";
export const WindowChoiceSchema = z.enum(WINDOW_CHOICES);
export type WindowChoice = z.infer<typeof WindowChoiceSchema>;

/** Non-secret preferences, persisted in localStorage. API keys live only in the encrypted vault. */
export const SettingsSnapshotSchema = z.object({
  activeProvider: ProviderIdSchema,
  providers: z.partialRecord(ProviderIdSchema, ProviderConfigSchema),
  sceneQuality: SceneQualitySchema.catch("high").default("high"),
  windowChoice: WindowChoiceSchema.catch(DEFAULT_WINDOW).default(DEFAULT_WINDOW),
  mergeVariants: z.boolean().default(true),
  promptShare: z.number().min(0).max(1).catch(DEFAULT_PROMPT_SHARE).default(DEFAULT_PROMPT_SHARE),
  liveInterval: LiveIntervalSchema.catch(DEFAULT_LIVE_INTERVAL).default(DEFAULT_LIVE_INTERVAL),
});
export type SettingsSnapshot = z.infer<typeof SettingsSnapshotSchema>;

export const SETTINGS_STORAGE_KEY = "llmcostlens.settings.v1";

export interface SettingsState extends SettingsSnapshot {
  providers: ProviderConfigs;
  /** Which providers have an encrypted key stored (runtime only, never persisted). */
  storedKeys: Partial<Record<ProviderId, true>>;
  keysLoaded: boolean;

  setActiveProvider: (id: ProviderId) => void;
  updateProviderConfig: (id: ProviderId, patch: Partial<ProviderConfig>) => void;
  resetProviderConfig: (id: ProviderId) => void;
  setSceneQuality: (value: SceneQuality) => void;
  setWindowChoice: (value: WindowChoice) => void;
  setMergeVariants: (value: boolean) => void;
  setPromptShare: (value: number) => void;
  setLiveInterval: (value: LiveInterval) => void;
  refreshStoredKeys: () => void;
  storeKey: (id: ProviderId, key: string) => Promise<void>;
  forgetKey: (id: ProviderId) => Promise<void>;
  clearAllKeys: () => Promise<void>;
}

function readStoredKeys(): Partial<Record<ProviderId, true>> {
  if (!isSecureStorageAvailable()) return {};
  return Object.fromEntries(listStoredProviders().map((id) => [id, true]));
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      activeProvider: DEFAULT_PROVIDER,
      providers: defaultConfigs(),
      sceneQuality: "high",
      windowChoice: DEFAULT_WINDOW,
      mergeVariants: true,
      promptShare: DEFAULT_PROMPT_SHARE,
      liveInterval: DEFAULT_LIVE_INTERVAL,
      storedKeys: {},
      keysLoaded: false,

      setActiveProvider: (id) => set({ activeProvider: id }),
      updateProviderConfig: (id, patch) =>
        set((state) => ({
          providers: { ...state.providers, [id]: { ...state.providers[id], ...patch } },
        })),
      resetProviderConfig: (id) =>
        set((state) => ({ providers: { ...state.providers, [id]: defaultProviderConfig(id) } })),
      setSceneQuality: (value) => set({ sceneQuality: value }),
      setWindowChoice: (value) => set({ windowChoice: value }),
      setMergeVariants: (value) => set({ mergeVariants: value }),
      setPromptShare: (value) => set({ promptShare: clampShare(value) }),
      setLiveInterval: (value) => set({ liveInterval: value }),

      refreshStoredKeys: () => set({ storedKeys: readStoredKeys(), keysLoaded: true }),
      storeKey: async (id, key) => {
        await saveApiKey(id, key);
        get().refreshStoredKeys();
      },
      forgetKey: async (id) => {
        await removeApiKey(id);
        get().refreshStoredKeys();
      },
      clearAllKeys: async () => {
        await clearAllApiKeys();
        get().refreshStoredKeys();
      },
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      // v2: the default window became "Latest day"; earlier visitors move to it once.
      version: 2,
      migrate: (persisted, version) =>
        version < 2 && persisted && typeof persisted === "object"
          ? { ...persisted, windowChoice: DEFAULT_WINDOW }
          : persisted,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state): SettingsSnapshot => ({
        activeProvider: state.activeProvider,
        providers: state.providers,
        sceneQuality: state.sceneQuality,
        windowChoice: state.windowChoice,
        mergeVariants: state.mergeVariants,
        promptShare: state.promptShare,
        liveInterval: state.liveInterval,
      }),
      merge: (persisted, current) => {
        const parsed = SettingsSnapshotSchema.safeParse(persisted);
        if (!parsed.success) return current;
        return {
          ...current,
          ...parsed.data,
          providers: { ...current.providers, ...parsed.data.providers },
        };
      },
    },
  ),
);

/** True when the active provider can be called (has a key, or needs none). */
export function selectIsProviderReady(state: SettingsState): boolean {
  return (
    !PROVIDER_META[state.activeProvider].requiresKey ||
    Boolean(state.storedKeys[state.activeProvider])
  );
}
