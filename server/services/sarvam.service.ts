import { config } from "../config";

const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";

/** Sarvam accepts at most 50 keyterms; these are the words most often misheard in sermons. */
export const SERMON_KEYTERMS = [
  "Genesis", "Exodus", "Leviticus", "Deuteronomy", "Joshua", "Judges", "1 Samuel", "2 Samuel",
  "1 Kings", "2 Kings", "Chronicles", "Nehemiah", "Esther", "Psalms", "Proverbs", "Ecclesiastes",
  "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Habakkuk", "Zechariah",
  "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "Corinthians", "Galatians",
  "Ephesians", "Philippians", "Colossians", "Thessalonians", "Timothy", "Hebrews", "James",
  "1 Peter", "Revelation", "chapter", "verse", "Jehovah", "Jesus Christ", "Holy Spirit",
  "यीशु मसीह", "परमेश्वर", "पवित्र आत्मा",
];

export interface SarvamTranscript {
  text: string;
  /** "en" | "hi" | other two-letter code, or "" when unknown. */
  language: string;
}

export function sarvamConfigured(): boolean {
  return Boolean(config.sarvamApiKey);
}

export function languageFromSarvam(code: string | null | undefined): string {
  return code ? code.split("-")[0]!.toLowerCase() : "";
}

export async function transcribeWithSarvam(
  audio: Buffer,
  filename: string,
  mimeType: string
): Promise<SarvamTranscript> {
  if (!config.sarvamApiKey) throw new Error("SARVAM_API_KEY is not set");

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType || "audio/webm" }), filename);
  form.append("model", config.sarvamModel);
  form.append("mode", config.sarvamMode);
  form.append("language_code", languageCodeForSarvam());
  form.append("keyterms", JSON.stringify(SERMON_KEYTERMS));

  const res = await fetch(SARVAM_STT_URL, {
    method: "POST",
    headers: { "api-subscription-key": config.sarvamApiKey },
    body: form,
    signal: AbortSignal.timeout(25_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    transcript?: string;
    language_code?: string | null;
    error?: { message?: string };
    message?: string;
  };
  if (!res.ok) {
    throw new Error(`Sarvam ${res.status}: ${body.error?.message ?? body.message ?? res.statusText}`);
  }
  return {
    text: (body.transcript ?? "").replace(/\s+/g, " ").trim(),
    language: languageFromSarvam(body.language_code),
  };
}

export function languageCodeForSarvam(): string {
  if (config.whisperLanguage === "en") return "en-IN";
  if (config.whisperLanguage === "hi") return "hi-IN";
  return "unknown";
}
