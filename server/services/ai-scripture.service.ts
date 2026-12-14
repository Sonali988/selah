import type { AiDetectResponse, BibleVersionCode, ScriptureSearchMatch } from "../../shared/types";
import { config } from "../config";
import type { ReferenceDetectionService } from "./reference-detection.service";
import type { ScriptureSearchService } from "./scripture-search.service";

export interface AiLine {
  id: string;
  text: string;
  /** Lines already sent in an earlier request are context only. */
  isNew: boolean;
}

type AiDetection = AiDetectResponse["results"][number];

const SYSTEM_PROMPT = `You find Bible verses in a live church sermon transcript.
The transcript is automatic speech-to-text in English, Hindi, or a mix (Hindi may be Devanagari or romanized).
A Hindi interpreter may repeat the English preacher line by line.
It contains recognition errors. Book names get misheard ("accept us"/"ax" = Acts, "Sam" = Psalm, "March" = Mark,
"Exoders" = Exodus, "Hebrew" = Hebrews) and numbers get garbled ("Hebrews 38" = Hebrews 3:8, "Philippians 14.2" = Philippians 4:2).

Report a verse only when the speaker:
- cites a reference (any language, any wording such as "chapter 4 verses 9 to 10" or "अध्याय 4 वचन 9"), or
- quotes or closely paraphrases the wording of a specific verse (any language).
Do NOT report verses that only share a topic or a common phrase like "Jesus loves you".
If a passage is quoted, give the single best verse (or a short range if several consecutive verses are recited).
Use English book names ("Psalms", "1 Peter", "Song of Solomon").
Only report verses that occur in lines marked NEW. Earlier lines are context to resolve the reference.
confidence: 0.9+ for an explicit citation, 0.7-0.9 for a clear quote, below 0.6 when unsure.
Return an empty list when nothing qualifies.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    verses: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          line: { type: "INTEGER", description: "Number of the transcript line where the verse occurs" },
          book: { type: "STRING" },
          chapter: { type: "INTEGER" },
          verse: { type: "INTEGER" },
          verse_end: { type: "INTEGER", nullable: true },
          kind: { type: "STRING", enum: ["cited", "quoted", "paraphrased"] },
          confidence: { type: "NUMBER" },
        },
        required: ["line", "book", "chapter", "verse", "kind", "confidence"],
      },
    },
  },
  required: ["verses"],
};

type GeminiVerse = {
  line: number;
  book: string;
  chapter: number;
  verse: number;
  verse_end?: number | null;
  kind: string;
  confidence: number;
};

export class AiScriptureService {
  constructor(
    private readonly scripture: ScriptureSearchService,
    private readonly detection: ReferenceDetectionService
  ) {}

  available(): boolean {
    return Boolean(config.geminiApiKey);
  }

  async detect(
    lines: AiLine[],
    options: { version?: BibleVersionCode; hindiVersion?: BibleVersionCode } = {}
  ): Promise<AiDetectResponse> {
    if (!this.available()) return { available: false, results: [] };
    const usable = lines.filter((l) => l.text.trim()).slice(-12);
    if (!usable.some((l) => l.isNew)) return { available: true, results: [] };

    const englishVersion = (options.version ?? config.defaultBibleVersion) as BibleVersionCode;
    const hindiVersion = (options.hindiVersion ?? config.hindiBibleVersion) as BibleVersionCode;

    const transcript = usable
      .map((l, i) => `[${i + 1}]${l.isNew ? " NEW" : ""} ${l.text.replace(/\s+/g, " ").trim()}`)
      .join("\n");

    let verses: GeminiVerse[];
    try {
      verses = await this.callGemini(transcript);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.warn(`AI verse finder: ${message}`);
      return { available: true, results: [], error: message };
    }

    const results: AiDetection[] = [];
    const seen = new Set<string>();
    for (const v of verses) {
      const line = usable[v.line - 1];
      if (!line?.isNew || !(v.confidence >= 0.5)) continue;
      const end = v.verse_end && v.verse_end > v.verse ? `-${v.verse_end}` : "";
      // Reuse the spoken-reference resolver so "Psalms"/"Psalm" and similar map onto this Bible's names.
      const normalized = this.detection.detectInText(`${v.book} ${v.chapter}:${v.verse}${end}`, englishVersion)[0]
        ?.normalized;
      if (!normalized || seen.has(normalized)) continue;
      const match = this.scripture.matchForReference(
        normalized,
        englishVersion,
        hindiVersion,
        Math.min(0.97, Math.max(0.5, v.confidence)),
        "ai"
      );
      if (!match) continue;
      seen.add(normalized);
      results.push({ lineId: line.id, match });
    }
    return { available: true, results };
  }

  private async callGemini(transcript: string): Promise<GeminiVerse[]> {
    try {
      return await this.callGeminiModel(config.geminiModel, transcript, 12_000);
    } catch (e) {
      if (!config.geminiFallbackModel || config.geminiFallbackModel === config.geminiModel) throw e;
      console.warn(`AI verse finder: ${config.geminiModel} failed (${e instanceof Error ? e.message : e}); retrying on ${config.geminiFallbackModel}`);
      return this.callGeminiModel(config.geminiFallbackModel, transcript, 15_000);
    }
  }

  private async callGeminiModel(model: string, transcript: string, timeoutMs: number): Promise<GeminiVerse[]> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: `Transcript:\n${transcript}` }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          ...(config.geminiThinking ? { thinkingConfig: { thinkingLevel: config.geminiThinking } } : {}),
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await res.json().catch(() => ({}))) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(`Gemini ${model} ${res.status}: ${body.error?.message ?? res.statusText}`);
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text.trim()) return [];
    const parsed = JSON.parse(text) as { verses?: GeminiVerse[] };
    return Array.isArray(parsed.verses) ? parsed.verses : [];
  }
}
