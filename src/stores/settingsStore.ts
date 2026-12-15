import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "@/api/client";

interface SettingsState {
  bibleVersion: string;
  hindiVersion: string;
  micDeviceIndex: number;
  versions: string[];
  loadVersions: () => Promise<void>;
  setBibleVersion: (v: string) => void;
  setHindiVersion: (v: string) => void;
  setMicDeviceIndex: (i: number) => void;
}

const ENGLISH_PREFERENCE = ["NKJV", "NKJV RED LETTER", "KJV", "KJV KING JAMES"];
const HINDI_PREFERENCE = ["BSIOV", "HINDI"];

function pick(versions: string[], current: string, preference: string[]): string {
  if (versions.includes(current)) return current;
  return preference.find((v) => versions.includes(v)) ?? versions[0] ?? current;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      bibleVersion: "NKJV",
      hindiVersion: "BSIOV",
      micDeviceIndex: -1,
      versions: [],
      loadVersions: async () => {
        const versions = await api.scriptureVersions();
        set({
          versions,
          bibleVersion: pick(versions, get().bibleVersion, ENGLISH_PREFERENCE),
          hindiVersion: pick(versions, get().hindiVersion, HINDI_PREFERENCE),
        });
      },
      setBibleVersion: (v) => set({ bibleVersion: v }),
      setHindiVersion: (v) => set({ hindiVersion: v }),
      setMicDeviceIndex: (i) => set({ micDeviceIndex: i }),
    }),
    {
      name: "sermon-assistant-settings",
      version: 2,
      // Earlier builds always forced KJV; start everyone on NKJV + BSI Hindi once.
      migrate: (persisted) => ({
        ...(persisted as Partial<SettingsState>),
        bibleVersion: "NKJV",
        hindiVersion: "BSIOV",
      }),
    }
  )
);
