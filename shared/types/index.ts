export type BibleVersionCode = "KJV" | "NIV" | "NKJV" | "AMPC" | string;

export interface TranscriptChunkDto {
  id: string;
  sermonId: string;
  timestamp: string;
  text: string;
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
  chapter?: number;
  verse?: number;
}

export interface ScriptureSearchMatch {
  reference: string;
  version: BibleVersionCode;
  text: string;
  confidence: number;
  matchType: "exact" | "fts" | "semantic" | "reference";
}

export interface FindScriptureResponse {
  exactMatch: ScriptureSearchMatch | null;
  similarMatch: ScriptureSearchMatch | null;
  candidates: ScriptureSearchMatch[];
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
}