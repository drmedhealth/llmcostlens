import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * The monthly AI budget typed on My usage. Only this one number is kept (in localStorage), so
 * the burn-down survives a reload; the usage file itself is never stored.
 */
interface UsageBudgetState {
  budget: number | null;
  setBudget: (value: number | null) => void;
}

export const useUsageBudget = create<UsageBudgetState>()(
  persist(
    (set) => ({
      budget: null,
      setBudget: (value) =>
        set({ budget: value != null && Number.isFinite(value) && value > 0 ? value : null }),
    }),
    {
      name: "llmcostlens.usage-budget.v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ budget: s.budget }),
    },
  ),
);
