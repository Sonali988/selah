import path from "path";

const root = path.resolve(__dirname, "..");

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
  autosaveIntervalMs: 5000,
  embeddingsCacheFile: path.join(root, "data", "embeddings-cache.json"),
  pythonDir: path.join(root, "python"),
  uploadDir: path.join(root, "data", "uploads"),
};