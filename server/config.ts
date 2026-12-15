import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "..");

// Values already set in the real environment win over .env.
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile);
  } catch (e) {
    console.warn(`Could not read ${envFile}:`, e instanceof Error ? e.message : e);
  }
}

function clampNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export const config = {
  port: Number(process.env.PORT ?? 3847),
  databaseUrl: process.env.DATABASE_URL ?? `file:${path.join(root, "data", "app.db")}`,
  bibleDataDir: path.resolve(process.env.BIBLE_DATA_DIR ?? path.join(root, "data", "bibles")),
  defaultBibleVersion: (process.env.DEFAULT_BIBLE_VERSION ?? "NKJV").toUpperCase(),
  /** Hindi translation used for Devanagari speech and shown beside English matches. */
  hindiBibleVersion: (process.env.HINDI_BIBLE_VERSION ?? "BSIOV").toUpperCase(),
  pythonBin: process.env.PYTHON_BIN ?? "python",
  /** `local` = Windows/Python on PATH; `wsl` = run scripts inside WSL (bypasses Smart App Control) */
  transcriptionMode: (process.env.TRANSCRIPTION_MODE ?? "local").toLowerCase() as "local" | "wsl",
  wslDistro: process.env.WSL_DISTRO ?? "",
  semanticModel: process.env.SEMANTIC_MODEL ?? "all-MiniLM-L6-v2",
  whisperModel: process.env.WHISPER_MODEL ?? "base.en",
  /** auto | en | hi. English-only models (*.en) always use en. */
  whisperLanguage: (process.env.WHISPER_LANGUAGE ?? "auto").toLowerCase(),
  /** Server mic: seconds of audio per transcript line. Short windows fragment sentences. */
  whisperWindowSeconds: clampNumber(process.env.WHISPER_WINDOW_SECONDS, 10, 6, 30),
  /** Seconds from the previous window kept so boundary words are not cut off. */
  whisperOverlapSeconds: clampNumber(process.env.WHISPER_OVERLAP_SECONDS, 2, 0, 8),
  /** Cloud speech: a clip goes out at the first pause after this many seconds… */
  liveClipMinSeconds: clampNumber(process.env.LIVE_CLIP_MIN_SECONDS, 4, 2, 10),
  /** …and never later than this (Sarvam REST accepts up to 30 s). */
  liveClipMaxSeconds: clampNumber(process.env.LIVE_CLIP_MAX_SECONDS, 8, 4, 25),
  sarvamApiKey: process.env.SARVAM_API_KEY?.trim() ?? "",
  sarvamModel: process.env.SARVAM_MODEL ?? "saaras:v4",
  /** codemix keeps English words in English and Hindi words in Devanagari. */
  sarvamMode: process.env.SARVAM_MODE ?? "codemix",
  /** sarvam (cloud, falls back to local Whisper) | whisper (local only). */
  speechProvider: (
    process.env.SPEECH_PROVIDER ?? (process.env.SARVAM_API_KEY?.trim() ? "sarvam" : "whisper")
  ).toLowerCase() as "sarvam" | "whisper",
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
  /** Flash-Lite answers in ~1–2 s; full Flash is more accurate but often 10 s+ under load. */
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-flash-lite-latest",
  /** Tried once when the main model errors, is overloaded, or times out. Empty = no retry. */
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL ?? "gemini-3.5-flash",
  /** Gemini thinking level (minimal | low | medium | high); lower is faster. Empty = model default. */
  geminiThinking: process.env.GEMINI_THINKING ?? "low",
  autosaveIntervalMs: 5000,
  embeddingsCacheFile: path.join(root, "data", "embeddings-cache.json"),
  pythonDir: path.join(root, "python"),
  uploadDir: path.join(root, "data", "uploads"),
};