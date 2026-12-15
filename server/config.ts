import fs from "fs";
import path from "path";

// tsx runs from server/; the compiled build runs from dist-server/server/.
const parent = path.resolve(__dirname, "..");
const root = path.basename(parent) === "dist-server" ? path.dirname(parent) : parent;

/** The installed app sets this to the user's app-data folder. */
const dataHome = path.resolve(process.env.SELAH_DATA_DIR ?? path.join(root, "data"));

// Values already set in the real environment win over .env.
const envFile = path.resolve(process.env.SELAH_ENV_FILE ?? path.join(root, ".env"));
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

const bibleDataDir = path.resolve(process.env.BIBLE_DATA_DIR ?? path.join(root, "data", "bibles"));
/** Where people drop extra Bible files; the installed app keeps this outside the read-only install folder. */
const userBibleDir = process.env.EXTRA_BIBLE_DIR ? path.resolve(process.env.EXTRA_BIBLE_DIR) : bibleDataDir;

export const config = {
  envFile,
  port: Number(process.env.PORT ?? 3847),
  /** Unset = all interfaces. The installed app pins this to 127.0.0.1. */
  host: process.env.HOST || undefined,
  databaseUrl: process.env.DATABASE_URL ?? `file:${path.join(dataHome, "app.db")}`,
  bibleDataDir,
  userBibleDir,
  bibleDataDirs: [...new Set([userBibleDir, bibleDataDir])],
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
  /** When SPEECH_PROVIDER is not set, saving a Sarvam key in Settings switches the provider. */
  speechProviderPinned: Boolean(process.env.SPEECH_PROVIDER),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
  /** Flash-Lite answers in ~1–2 s; full Flash is more accurate but often 10 s+ under load. */
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-flash-lite-latest",
  /** Tried once when the main model errors, is overloaded, or times out. Empty = no retry. */
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL ?? "gemini-3.5-flash",
  /** Gemini thinking level (minimal | low | medium | high); lower is faster. Empty = model default. */
  geminiThinking: process.env.GEMINI_THINKING ?? "low",
  autosaveIntervalMs: 5000,
  embeddingsCacheFile: path.join(dataHome, "embeddings-cache.json"),
  pythonDir: path.join(root, "python"),
  uploadDir: path.join(dataHome, "uploads"),
};