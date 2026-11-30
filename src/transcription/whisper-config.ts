/** Browser Whisper (Transformers.js). Prefer base.en; falls back to tiny.en if only that is cached. */

export const BROWSER_WHISPER_MODEL_PRIMARY = "Xenova/whisper-base.en" as const;
export const BROWSER_WHISPER_MODEL_FALLBACK = "Xenova/whisper-tiny.en" as const;

export const BROWSER_WHISPER_MODEL_IDS = [
  BROWSER_WHISPER_MODEL_PRIMARY,
  BROWSER_WHISPER_MODEL_FALLBACK,
] as const;

export function browserModelFolder(modelId: string): string {
  return modelId.replace(/^Xenova\//, "");
}

/** Mic slice length for room capture (ms). Longer = more context, slower updates. */
export const ROOM_MIC_CHUNK_MS = 25_000;