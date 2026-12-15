import type {
  ApiKeysStatus,
  ArchiveFilters,
  CreateSermonInput,
  FindScriptureResponse,
  ScriptureSuggestResponse,
  AiDetectResponse,
  HighlightDto,
  HighlightType,
  ScriptureReferenceDto,
  ScriptureSearchMatch,
  SermonDto,
  TranscriptChunkDto,
  VerseResult,
} from "@shared/types";
import { ApiError, parseApiErrorBody } from "./errors";

const API_BASE =
  window.sermonAssistant?.apiBase ?? import.meta.env.VITE_API_URL ?? "http://127.0.0.1:3847/api";

export function liveEventsUrl(sermonId: string, version?: string, hindiVersion?: string): string {
  const q = new URLSearchParams();
  if (version) q.set("version", version);
  if (hindiVersion) q.set("hindiVersion", hindiVersion);
  return `${API_BASE}/sermons/${sermonId}/live-events?${q.toString()}`;
}

export interface TranscriptionHealthDto {
  ready: boolean;
  configuredMode: string;
  activeMode: string;
  autoWslFallback: boolean;
  blockedByPolicy: boolean;
  message: string;
  clientTranscriptionAvailable: boolean;
  details?: unknown;
}

function parseJsonResponse<T>(text: string, status: number, context: string): T {
  const trimmed = text.trim();
  if (!trimmed) return undefined as T;
  if (trimmed.startsWith("<") || trimmed.startsWith("<!DOCTYPE")) {
    throw new ApiError(
      `Backend returned HTML instead of JSON (${context}). Is the API running at ${API_BASE}?`,
      status,
      { bodyPreview: trimmed.slice(0, 160) }
    );
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new ApiError(`Invalid JSON from API (${context}): ${trimmed.slice(0, 200)}`, status);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const body = await res.text();
  if (!res.ok) {
    const payload = parseApiErrorBody(body);
    const msg =
      typeof payload === "object" && payload !== null && "error" in payload
        ? String((payload as { error: string }).error)
        : body || res.statusText;
    throw new ApiError(msg, res.status, payload);
  }
  if (res.status === 204) return undefined as T;
  return parseJsonResponse<T>(body, res.status, path);
}

export const api = {
  health: () => request<{ ok: boolean }>("/health"),

  listSermons: () => request<SermonDto[]>("/sermons"),
  createSermon: (input: CreateSermonInput) =>
    request<SermonDto>("/sermons", { method: "POST", body: JSON.stringify(input) }),
  getSermon: (id: string) => request<SermonDto>(`/sermons/${id}`),
  startSession: (id: string) => request<SermonDto>(`/sermons/${id}/start`, { method: "POST" }),
  endSession: (id: string) => request<SermonDto>(`/sermons/${id}/end`, { method: "POST" }),
  archiveSermon: (id: string) => request<SermonDto>(`/sermons/${id}/archive`, { method: "POST" }),

  getTranscript: (id: string) => request<TranscriptChunkDto[]>(`/sermons/${id}/transcript`),
  addTranscriptChunk: (id: string, text: string, bibleVersion?: string) =>
    request<TranscriptChunkDto>(`/sermons/${id}/transcript`, {
      method: "POST",
      body: JSON.stringify({ text, bibleVersion }),
    }),

  getReferences: (id: string) => request<ScriptureReferenceDto[]>(`/sermons/${id}/references`),
  pinScripture: (
    id: string,
    match: { reference: string; version?: string; text?: string; confidence?: number }
  ) =>
    request<ScriptureReferenceDto>(`/sermons/${id}/references`, {
      method: "POST",
      body: JSON.stringify({
        reference: match.reference,
        version: match.version,
        verseText: match.text,
        confidence: match.confidence,
      }),
    }),
  getHighlights: (id: string) => request<HighlightDto[]>(`/sermons/${id}/highlights`),
  addHighlight: (
    id: string,
    type: HighlightType,
    content: string,
    meta?: { chunkId?: string; startOffset?: number; endOffset?: number }
  ) =>
    request<HighlightDto>(`/sermons/${id}/highlights`, {
      method: "POST",
      body: JSON.stringify({ type, content, ...meta }),
    }),

  scriptureVersions: () => request<string[]>("/scripture/versions"),
  lookupScripture: (reference: string, version?: string) =>
    request<VerseResult[]>(
      `/scripture/lookup?reference=${encodeURIComponent(reference)}${version ? `&version=${version}` : ""}`
    ),
  searchScripture: (q: string, version?: string) =>
    request<ScriptureSearchMatch[]>(
      `/scripture/search?q=${encodeURIComponent(q)}${version ? `&version=${version}` : ""}`
    ),
  findScripture: (text: string, version?: string) =>
    request<FindScriptureResponse>("/scripture/find", {
      method: "POST",
      body: JSON.stringify({ text, version }),
    }),
  liveVerses: (sermonId: string) =>
    request<{ local: Record<string, ScriptureSearchMatch[]>; ai: Record<string, ScriptureSearchMatch[]> }>(
      `/sermons/${sermonId}/live-verses`
    ),
  aiFindScripture: (text: string, options: { version?: string; hindiVersion?: string } = {}) =>
    request<{ available: boolean; results: ScriptureSearchMatch[]; error?: string }>("/scripture/ai-find", {
      method: "POST",
      body: JSON.stringify({ text, ...options }),
    }),
  aiDetectScripture: (
    lines: { id: string; text: string; isNew: boolean }[],
    options: { version?: string; hindiVersion?: string } = {}
  ) =>
    request<AiDetectResponse>("/scripture/ai-detect", {
      method: "POST",
      body: JSON.stringify({ lines, ...options }),
    }),
  suggestScripture: (
    text: string,
    options: { version?: string; hindiVersion?: string; mode?: "live" | "find" } = {}
  ) =>
    request<ScriptureSuggestResponse>("/scripture/suggest", {
      method: "POST",
      body: JSON.stringify({ text, ...options }),
    }),

  searchArchive: (filters: ArchiveFilters) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    return request<SermonDto[]>(`/archive?${params.toString()}`);
  },

  startTranscription: (sermonId: string, deviceIndex?: number) =>
    request<{ ok: boolean }>("/transcription/start", {
      method: "POST",
      body: JSON.stringify({ sermonId, deviceIndex }),
    }),
  stopTranscription: () => request<{ ok: boolean }>("/transcription/stop", { method: "POST" }),
  transcriptionStatus: () =>
    request<{
      running: boolean;
      ready: boolean;
      mode?: string;
      message?: string;
      blockedByPolicy?: boolean;
      clientTranscriptionAvailable?: boolean;
      lastLog?: string;
      cloudSpeech?: boolean;
      speechProvider?: "sarvam" | "whisper";
      aiScripture?: boolean;
    }>("/transcription/status"),
  /** Laptop-mic clip → Sarvam on the server. Throws ApiError 503 when cloud speech is unavailable. */
  transcribeChunk: async (sermonId: string, file: File, version?: string) => {
    const form = new FormData();
    form.append("sermonId", sermonId);
    if (version) form.append("version", version);
    form.append("audio", file);
    const res = await fetch(`${API_BASE}/transcription/chunk`, { method: "POST", body: form });
    const body = await res.text();
    if (!res.ok) {
      const payload = parseApiErrorBody(body);
      const msg =
        typeof payload === "object" && payload !== null && "error" in payload
          ? String((payload as { error: string }).error)
          : body || res.statusText;
      throw new ApiError(msg, res.status, payload);
    }
    return parseJsonResponse<{ chunk: TranscriptChunkDto | null; provider: string }>(
      body,
      res.status,
      "/transcription/chunk"
    );
  },
  transcriptionHealth: (force?: boolean) =>
    request<TranscriptionHealthDto>(`/transcription/health${force ? "?force=1" : ""}`),
  transcribeAudioFile: async (sermonId: string, file: File) => {
    const form = new FormData();
    form.append("sermonId", sermonId);
    form.append("audio", file);
    const res = await fetch(`${API_BASE}/transcription/file`, { method: "POST", body: form });
    if (!res.ok) {
      const body = await res.text();
      const payload = parseApiErrorBody(body);
      const msg =
        typeof payload === "object" && payload !== null && "error" in payload
          ? String((payload as { error: string }).error)
          : body || res.statusText;
      throw new ApiError(msg, res.status, payload);
    }
    const body = await res.text();
    return parseJsonResponse<{ ok: boolean; file: string; backend?: string }>(body, res.status, "/transcription/file");
  },

  exportUrl: (sermonId: string, format: "pdf" | "docx" | "markdown") =>
    `${API_BASE}/export/${sermonId}/${format}`,

  apiKeys: () => request<ApiKeysStatus>("/settings/keys"),
  saveApiKeys: (keys: { sarvamApiKey?: string; geminiApiKey?: string }) =>
    request<ApiKeysStatus>("/settings/keys", { method: "PUT", body: JSON.stringify(keys) }),
};