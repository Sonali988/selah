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
Words introduced by "Jesus said", "the Bible says", "it is written", "Paul says", "वचन कहता है", "यीशु ने कहा",
"लिखा है" are almost always a quote or paraphrase: identify that verse even when the wording is loose.
When the same saying appears in several passages, report the one whose wording is closest.
Do NOT report verses that only share a topic or a common phrase like "Jesus loves you".
If a passage is quoted, give the single best verse (or a short range if several consecutive verses are recited).
Use English book names ("Psalms", "1 Peter", "Song of Solomon").
Only report verses that occur in lines marked NEW. Earlier lines are context to resolve the reference.
confidence: 0.9+ for an explicit citation, 0.7-0.9 for a clear quote, below 0.6 when unsure.
Return an empty list when nothing qualifies.`;

const FIND_PROMPT = `A church media volunteer highlighted words from a sermon transcript (English, Hindi, or mixed;
speech-to-text, so words may be misheard). Identify the Bible verse(s) the words quote, paraphrase, or cite.
Think of how the verse is worded in common translations (NKJV, KJV, Hindi BSI) and in popular sermons, even when
the speaker changed the wording.
Return up to 3 candidates, best first, with line set to 1. Prefer the single verse that is being quoted; use a
short range only when several consecutive verses are recited. Use English book names.
When the same saying appears in more than one passage (parallel Gospel accounts, Jesus repeating himself, an Old
Testament verse quoted in the New), list each of those passages, closest wording first.
confidence: 0.9+ when you are sure which verse it is, 0.5-0.8 for plausible alternatives.
Return an empty list only when the words are not from the Bible at all.`;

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
      verses = await this.callGemini(SYSTEM_PROMPT, `Transcript:\n${transcript}`);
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
      const match = this.toMatch(v, englishVersion, hindiVersion);
      if (!match || seen.has(match.reference)) continue;
      seen.add(match.reference);
      results.push({ lineId: line.id, match });
    }
    return { available: true, results };
  }

  /** Find Scripture: which verses does this highlighted text quote or paraphrase? Best first. */
  async find(
    text: string,
    options: { version?: BibleVersionCode; hindiVersion?: BibleVersionCode } = {}
  ): Promise<{ available: boolean; results: ScriptureSearchMatch[]; error?: string }> {
    if (!this.available()) return { available: false, results: [] };
    const englishVersion = (options.version ?? config.defaultBibleVersion) as BibleVersionCode;
    const hindiVersion = (options.hindiVersion ?? config.hindiBibleVersion) as BibleVersionCode;
    let verses: GeminiVerse[];
    try {
      verses = await this.callGemini(FIND_PROMPT, `[1] ${text.replace(/\s+/g, " ").trim()}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.warn(`AI find: ${message}`);
      return { available: true, results: [], error: message };
    }
    const results: ScriptureSearchMatch[] = [];
    for (const v of verses.slice(0, 3)) {
      if (!(v.confidence >= 0.3)) continue;
      const match = this.toMatch(v, englishVersion, hindiVersion);
      if (match && !results.some((r) => r.reference === match.reference)) results.push(match);
    }
    return { available: true, results };
  }

  private toMatch(
    v: GeminiVerse,
    englishVersion: BibleVersionCode,
    hindiVersion: BibleVersionCode
  ): ScriptureSearchMatch | null {
    const end = v.verse_end && v.verse_end > v.verse ? `-${v.verse_end}` : "";
    // Reuse the spoken-reference resolver so "Psalms"/"Psalm" and similar map onto this Bible's names.
    const normalized = this.detection.detectInText(`${v.book} ${v.chapter}:${v.verse}${end}`, englishVersion)[0]
      ?.normalized;
    if (!normalized) return null;
    return this.scripture.matchForReference(
      normalized,
      englishVersion,
      hindiVersion,
      Math.min(0.97, Math.max(0.3, v.confidence)),
      "ai"
    );
  }

  /** Main model, then one retry on the fallback model; short limits so live results stay fresh. */
  private async callGemini(system: string, userText: string): Promise<GeminiVerse[]> {
    try {
      return await this.callGeminiModel(config.geminiModel, system, userText, 8_000);
    } catch (e) {
      if (!config.geminiFallbackModel || config.geminiFallbackModel === config.geminiModel) throw e;
      console.warn(`AI verse finder: ${config.geminiModel} failed (${e instanceof Error ? e.message : e}); retrying on ${config.geminiFallbackModel}`);
      return this.callGeminiModel(config.geminiFallbackModel, system, userText, 8_000);
    }
  }

  private async callGeminiModel(
    model: string,
    system: string,
    userText: string,
    timeoutMs: number
  ): Promise<GeminiVerse[]> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: userText }] }],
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
