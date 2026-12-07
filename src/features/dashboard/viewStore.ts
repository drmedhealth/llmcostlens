import { create } from "zustand";

/** Session-only view state shared by the dashboard routes (mirrored in the URL query). */
export interface ViewState {
  /** Company id to filter by, or "all". */
  company: string;
  setCompany: (company: string) => void;
}

export const ALL_COMPANIES = "all";

export const useViewStore = create<ViewState>()((set) => ({
  company: ALL_COMPANIES,
  setCompany: (company) => set({ company: company.trim() || ALL_COMPANIES }),
}));

/** True when a model of `companyId` passes the current filter. */
export function matchesCompany(filter: string, companyId: string): boolean {
  return filter === ALL_COMPANIES || filter === companyId;
}
