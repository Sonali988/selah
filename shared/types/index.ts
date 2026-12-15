export type BibleVersionCode = "KJV" | "NIV" | "NKJV" | "AMPC" | string;

export interface TranscriptChunkDto {
  id: string;
  sermonId: string;
  timestamp: string;
  text: string;
  /** English translation when the line was spoken in Hindi. */
  translation?: string | null;
  language?: string | null;
}

export interface SermonDto {
  id: string;
  title: string;
  speaker: string;
  date: string;
  theme: string;
  tags: string[];
  status: "DRAFT" | "LIVE" | "ENDED" | "ARCHIVED";
  startedAt?: string | null;
  endedAt?: string | null;
}

export interface CreateSermonInput {
  title: string;
  speaker: string;
  date: string;
  theme?: string;
  tags?: string[];
}

export interface ScriptureReferenceDto {
  id: string;
  sermonId: string;
  reference: string;
  version: string;
  verseText: string;
  confidence: number;
  source: "DETECTED" | "MANUAL" | "SEMANTIC";
}

export type HighlightType = "KEY_POINT" | "QUOTE" | "PRAYER_POINT";

export interface HighlightDto {
  id: string;
  sermonId: string;
  type: HighlightType;
  content: string;
  chunkId?: string | null;
  startOffset?: number | null;
  endOffset?: number | null;
  createdAt: string;
}

export interface VerseResult {
  reference: string;
  version: BibleVersionCode;
  text: string;
  book?: string;
  /** 1–66 in Protestant order; pairs the same verse across translations. */
  bookNumber?: number;
  chapter?: number;
  verse?: number;
}

export interface ScriptureSearchMatch {
  reference: string;
  version: BibleVersionCode;
  text: string;
  confidence: number;
  matchType: "exact" | "fts" | "semantic" | "reference" | "ai";
  /** Same verse in the Hindi Bible (or English, when the primary is Hindi). */
  secondary?: { version: BibleVersionCode; text: string };
}

export interface FindScriptureResponse {
  exactMatch: ScriptureSearchMatch | null;
  similarMatch: ScriptureSearchMatch | null;
  candidates: ScriptureSearchMatch[];
}

export interface ScriptureClauseSuggestion {
  clause: string;
  matches: ScriptureSearchMatch[];
}

export interface ScriptureSuggestResponse {
  bibleAvailable: boolean;
  suggestions: ScriptureClauseSuggestion[];
}

export interface AiDetectResponse {
  /** False when no GEMINI_API_KEY is configured. */
  available: boolean;
  results: { lineId: string; match: ScriptureSearchMatch }[];
  error?: string;
}

export interface ApiKeyStatus {
  set: boolean;
  /** Last 4 characters, so people can tell which key is saved without exposing it. */
  last4?: string;
}

export interface ApiKeysStatus {
  sarvam: ApiKeyStatus;
  gemini: ApiKeyStatus;
  /** Folder where extra Bible .sqlite files can be added. */
  bibleFolder: string;
}

export interface ArchiveFilters {
  speaker?: string;
  dateFrom?: string;
  dateTo?: string;
  scripture?: string;
  keyword?: string;
}

export interface ExportFormat {
  format: "pdf" | "docx" | "markdown";
}

export interface WhisperTranscriptEvent {
  type: "partial" | "final";
  text: string;
  timestamp: string;
  language?: string;
  translation?: string;
  provider?: "sarvam" | "whisper";
}