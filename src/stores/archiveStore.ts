import { create } from "zustand";
import { api } from "@/api/client";
import type { ArchiveFilters, SermonDto } from "@shared/types";

interface ArchiveState {
  results: SermonDto[];
  filters: ArchiveFilters;
  loading: boolean;
  search: (filters?: ArchiveFilters) => Promise<void>;
  setFilters: (f: Partial<ArchiveFilters>) => void;
}

export const useArchiveStore = create<ArchiveState>((set, get) => ({
  results: [],
  filters: {},
  loading: false,
  setFilters: (f) => set({ filters: { ...get().filters, ...f } }),
  search: async (filters) => {
    const merged = filters ?? get().filters;
    set({ loading: true, filters: merged });
    const results = await api.searchArchive(merged);
    set({ results, loading: false });
  },
}));