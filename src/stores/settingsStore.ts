import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "@/api/client";

interface SettingsState {
  bibleVersion: string;
  micDeviceIndex: number;
  versions: string[];
  loadVersions: () => Promise<void>;
  setBibleVersion: (v: string) => void;
  setMicDeviceIndex: (i: number) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      bibleVersion: "KJV",
      micDeviceIndex: -1,
      versions: [],
      loadVersions: async () => {
        const versions = await api.scriptureVersions();
        set({ versions });
        const kjv = versions.find((v) => v === "KJV" || v.startsWith("KJV "));
        if (kjv) set({ bibleVersion: kjv });
        else if (versions.length && !versions.includes("KJV")) {
          const first = versions[0];
          if (first) set({ bibleVersion: first });
        }
      },
      setBibleVersion: (v) => set({ bibleVersion: v }),
      setMicDeviceIndex: (i) => set({ micDeviceIndex: i }),
    }),
    { name: "sermon-assistant-settings" }
  )
);