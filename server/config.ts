import path from "path";

const root = path.resolve(__dirname, "..");

function clampNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export const config = {
  port: Number(process.env.PORT ?? 3847),
  databaseUrl: process.env.DATABASE_URL ?? `file:${path.join(root, "data", "app.db")}`,
  bibleDataDir: path.resolve(process.env.BIBLE_DATA_DIR ?? path.join(root, "data", "bibles")),
  defaultBibleVersion: (process.env.DEFAULT_BIBLE_VERSION ?? "KJV").toUpperCase(),
  pythonBin: process.env.PYTHON_BIN ?? "python",
  /** `local` = Windows/Python on PATH; `wsl` = run scripts inside WSL (bypasses Smart App Control) */
  transcriptionMode: (process.env.TRANSCRIPTION_MODE ?? "local").toLowerCase() as "local" | "wsl",
  wslDistro: process.env.WSL_DISTRO ?? "",
  semanticModel: process.env.SEMANTIC_MODEL ?? "all-MiniLM-L6-v2",
  whisperModel: process.env.WHISPER_MODEL ?? "base.en",
  /** Server mic: seconds of audio per transcript line. Short windows fragment sentences. */
  whisperWindowSeconds: clampNumber(process.env.WHISPER_WINDOW_SECONDS, 10, 6, 30),
  /** Seconds from the previous window kept so boundary words are not cut off. */
  whisperOverlapSeconds: clampNumber(process.env.WHISPER_OVERLAP_SECONDS, 2, 0, 8),
  autosaveIntervalMs: 5000,
  embeddingsCacheFile: path.join(root, "data", "embeddings-cache.json"),
  pythonDir: path.join(root, "python"),
  uploadDir: path.join(root, "data", "uploads"),
};