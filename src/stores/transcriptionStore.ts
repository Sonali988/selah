import { create } from "zustand";
import { api, type TranscriptionHealthDto } from "@/api/client";

interface TranscriptionState {
  health: TranscriptionHealthDto | null;
  loading: boolean;
  refreshHealth: (force?: boolean) => Promise<TranscriptionHealthDto>;
}

export const useTranscriptionStore = create<TranscriptionState>((set) => ({
  health: null,
  loading: false,
  refreshHealth: async (force) => {
    set({ loading: true });
    try {
      const health = await api.transcriptionHealth(Boolean(force));
      set({ health, loading: false });
      return health;
    } catch {
      const fallback: TranscriptionHealthDto = {
        ready: false,
        configuredMode: "local",
        activeMode: "local",
        autoWslFallback: false,
        blockedByPolicy: true,
        message: "Could not reach transcription health endpoint.",
        clientTranscriptionAvailable: true,
      };
      set({ health: fallback, loading: false });
      return fallback;
    }
  },
}));