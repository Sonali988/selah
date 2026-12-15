import { create } from "zustand";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import { normalizeBibleVersionForApi } from "@/lib/bible-version";
import { getMicChunkCapture } from "@/transcription/mic-chunk-capture";
import type {
  FindScriptureResponse,
  HighlightDto,
  ScriptureReferenceDto,
  SermonDto,
  TranscriptChunkDto,
} from "@shared/types";

interface SermonState {
  activeSermon: SermonDto | null;
  transcript: TranscriptChunkDto[];
  references: ScriptureReferenceDto[];
  highlights: HighlightDto[];
  selectedText: string;
  findResults: FindScriptureResponse | null;
  transcriptionRunning: boolean;
  browserTranscribing: boolean;
  browserRoomListening: boolean;
  browserTranscribeStatus: string;
  loading: boolean;
  error: string | null;
  bibleVersionForSession: string;

  setActiveSermon: (sermon: SermonDto | null) => void;
  setBibleVersionForSession: (v: string) => void;
  loadLiveData: (sermonId: string) => Promise<void>;
  refreshTranscript: () => Promise<void>;
  refreshLivePanels: () => Promise<void>;
  startSession: (sermonId: string) => Promise<void>;
  endSession: (sermonId: string) => Promise<void>;
  startTranscription: (deviceIndex?: number) => Promise<void>;
  stopTranscription: () => Promise<void>;
  startBrowserRoomListen: () => Promise<void>;
  stopBrowserRoomListen: () => void;
  setSelectedText: (text: string) => void;
  /** A line pushed by the server before the next poll. */
  upsertChunk: (chunk: TranscriptChunkDto) => void;
  findScripture: (version?: string) => Promise<void>;
  addHighlight: (type: "KEY_POINT" | "QUOTE" | "PRAYER_POINT") => Promise<void>;
  pollLive: () => Promise<void>;
  transcribeRecording: (file: File) => Promise<"server" | "browser">;
  addManualTranscript: (text: string) => Promise<void>;
  syncTranscriptionRunning: () => Promise<void>;
  clearError: () => void;
}

/** Cloud clips end at the first pause after 4 s (8 s at most) so lines follow the preacher closely. */
const CLOUD_CLIP_MIN_MS = 4_000;
const CLOUD_CLIP_MAX_MS = 8_000;

async function ensureLiveSession(get: () => SermonState, set: (p: Partial<SermonState>) => void) {
  const id = get().activeSermon?.id;
  if (!id) throw new Error("Select a sermon session first");
  if (get().activeSermon?.status !== "LIVE") {
    await api.startSession(id);
    set({ activeSermon: await api.getSermon(id) });
  }
  return id;
}

export const useSermonStore = create<SermonState>((set, get) => ({
  activeSermon: null,
  transcript: [],
  references: [],
  highlights: [],
  selectedText: "",
  findResults: null,
  transcriptionRunning: false,
  browserTranscribing: false,
  browserRoomListening: false,
  browserTranscribeStatus: "",
  loading: false,
  error: null,
  bibleVersionForSession: "KJV",

  setActiveSermon: (sermon) => set({ activeSermon: sermon }),
  setBibleVersionForSession: (v) => set({ bibleVersionForSession: v }),

  loadLiveData: async (sermonId) => {
    set({ loading: true, error: null });
    try {
      const [sermon, transcript, references, highlights] = await Promise.all([
        api.getSermon(sermonId),
        api.getTranscript(sermonId),
        api.getReferences(sermonId),
        api.getHighlights(sermonId),
      ]);
      const status = await api.transcriptionStatus();
      set({
        activeSermon: sermon,
        transcript,
        references,
        highlights,
        transcriptionRunning: status.running,
        loading: false,
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Failed to load", loading: false });
    }
  },

  refreshTranscript: async () => {
    const id = get().activeSermon?.id;
    if (!id) return;
    const [transcript, references] = await Promise.all([
      api.getTranscript(id),
      api.getReferences(id),
    ]);
    set({ transcript, references });
  },

  refreshLivePanels: async () => {
    const id = get().activeSermon?.id;
    if (!id) return;
    const [transcript, references, highlights] = await Promise.all([
      api.getTranscript(id),
      api.getReferences(id),
      api.getHighlights(id),
    ]);
    set({ transcript, references, highlights });
  },

  startSession: async (sermonId) => {
    const sermon = await api.startSession(sermonId);
    set({ activeSermon: sermon });
  },

  endSession: async (sermonId) => {
    get().stopBrowserRoomListen();
    await api.stopTranscription();
    const sermon = await api.endSession(sermonId);
    set({
      activeSermon: sermon,
      transcriptionRunning: false,
      browserTranscribing: false,
      browserRoomListening: false,
      browserTranscribeStatus: "",
    });
    await get().refreshLivePanels();
  },

  startTranscription: async (deviceIndex) => {
    const id = get().activeSermon?.id;
    if (!id) throw new Error("Select a sermon session first");
    await api.startTranscription(id, deviceIndex);
    set({ transcriptionRunning: true });
  },

  stopTranscription: async () => {
    await api.stopTranscription();
    set({ transcriptionRunning: false });
    await get().refreshLivePanels();
  },

  startBrowserRoomListen: async () => {
    await ensureLiveSession(get, set);
    get().stopBrowserRoomListen();
    await api.stopTranscription();
    set({ transcriptionRunning: false, error: null });

    const status = await api.transcriptionStatus().catch(() => null);
    const useCloud = Boolean(status?.cloudSpeech);
    let browserModelReady = false;

    const warmBrowserModel = async () => {
      if (browserModelReady) return;
      set({ browserTranscribing: true, browserTranscribeStatus: "Downloading speech model (once, needs internet)…" });
      const { warmBrowserWhisperModel } = await import("@/transcription/browser-whisper");
      await warmBrowserWhisperModel((s) => set({ browserTranscribeStatus: s }));
      browserModelReady = true;
      set({ browserTranscribing: false });
    };

    if (!useCloud) {
      try {
        await warmBrowserModel();
      } catch (e) {
        set({
          browserTranscribing: false,
          browserTranscribeStatus: "",
          error: e instanceof Error ? e.message : "Could not load speech model",
        });
        return;
      }
    }

    const listeningStatus = () =>
      useCloud ? "Listening (Sarvam · Hindi + English)" : "Listening (browser Whisper · English only)";

    const transcribeInBrowser = async (file: File, id: string, version: string) => {
      await warmBrowserModel();
      const { transcribeAudioBlobInBrowser } = await import("@/transcription/browser-whisper");
      await transcribeAudioBlobInBrowser(file, async (text) => {
        await api.addTranscriptChunk(id, text.trim(), version);
        await get().refreshLivePanels();
      });
    };

    let chunkChain = Promise.resolve();
    const capture = getMicChunkCapture();

    await capture.start(
      (file, info) => {
        chunkChain = chunkChain.then(async () => {
          if (!get().browserRoomListening) return;
          // Nothing but room noise: skip (saves cloud minutes and avoids hallucinated lines).
          if (info.voicedRatio < 0.08) return;
          set({ browserTranscribing: true, browserTranscribeStatus: "Transcribing…" });
          const version = normalizeBibleVersionForApi(get().bibleVersionForSession);
          const id = get().activeSermon!.id;
          try {
            if (useCloud) {
              try {
                const { chunk } = await api.transcribeChunk(id, file, version);
                if (chunk) await get().refreshLivePanels();
                return;
              } catch (e) {
                if (!(e instanceof ApiError && e.status === 503)) throw e;
                set({ browserTranscribeStatus: "Cloud speech unavailable — using browser Whisper for this clip" });
              }
            }
            await transcribeInBrowser(file, id, version);
          } catch (e) {
            set({ error: e instanceof Error ? e.message : "Room transcription failed" });
          } finally {
            set({ browserTranscribing: false });
            if (get().browserRoomListening) set({ browserTranscribeStatus: listeningStatus() });
          }
        });
      },
      useCloud ? CLOUD_CLIP_MAX_MS : undefined,
      useCloud ? { pauseAfterMs: CLOUD_CLIP_MIN_MS } : {}
    );

    set({ browserRoomListening: true, browserTranscribeStatus: listeningStatus() });
  },

  stopBrowserRoomListen: () => {
    getMicChunkCapture().stop();
    set({ browserRoomListening: false, browserTranscribeStatus: "", browserTranscribing: false });
  },

  setSelectedText: (text) => set({ selectedText: text }),

  upsertChunk: (chunk) => {
    if (get().activeSermon?.id !== chunk.sermonId) return;
    const transcript = get().transcript;
    if (transcript.some((c) => c.id === chunk.id)) return;
    set({ transcript: [...transcript, chunk].sort((a, b) => a.timestamp.localeCompare(b.timestamp)) });
  },

  findScripture: async (version) => {
    const text = get().selectedText.trim();
    if (!text) return;
    const result = await api.findScripture(text, version);
    set({ findResults: result });
  },

  addHighlight: async (type) => {
    const id = get().activeSermon?.id;
    const content = get().selectedText.trim();
    if (!id || !content) return;
    const h = await api.addHighlight(id, type, content);
    set({ highlights: [...get().highlights, h] });
  },

  pollLive: async () => {
    const id = get().activeSermon?.id;
    if (!id || get().activeSermon?.status !== "LIVE") return;
    await get().refreshLivePanels();
    await get().syncTranscriptionRunning();
  },

  syncTranscriptionRunning: async () => {
    const status = await api.transcriptionStatus();
    if (!status.running && get().transcriptionRunning) {
      set({ transcriptionRunning: false });
    }
  },

  transcribeRecording: async (file) => {
    const id = await ensureLiveSession(get, set);

    const runBrowser = async (): Promise<"browser"> => {
      set({ browserTranscribing: true, transcriptionRunning: false, browserTranscribeStatus: "Starting…" });
      const { transcribeAudioFileInBrowser } = await import("@/transcription/browser-whisper");

      let savedLines = 0;
      try {
        savedLines = await transcribeAudioFileInBrowser(
          file,
          async (text) => {
            const version = normalizeBibleVersionForApi(get().bibleVersionForSession);
            await api.addTranscriptChunk(id, text.trim(), version);
            await get().refreshLivePanels();
          },
          (status) => set({ browserTranscribeStatus: status })
        );
      } finally {
        set({ browserTranscribing: false, browserTranscribeStatus: "" });
      }

      await get().refreshLivePanels();

      if (savedLines === 0) {
        throw new Error(
          "Browser transcription produced no text. Open DevTools (F12) → Console for errors, or use Add manual line."
        );
      }

      return "browser";
    };

    const health = await api.transcriptionHealth(true);
    if (!health.ready) {
      return runBrowser();
    }

    const beforeCount = get().transcript.length;
    try {
      await api.transcribeAudioFile(id, file);
    } catch (e) {
      const unavailable =
        e instanceof ApiError &&
        e.status === 503 &&
        typeof e.payload === "object" &&
        e.payload !== null &&
        (e.payload as { clientTranscriptionAvailable?: boolean }).clientTranscriptionAvailable;
      if (!unavailable) throw e;
      return runBrowser();
    }

    set({ browserTranscribeStatus: "Server transcribing file…" });
    const deadline = Date.now() + 15 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      await get().refreshLivePanels();
      const status = await api.transcriptionStatus();
      if (get().transcript.length > beforeCount) {
        set({ browserTranscribeStatus: "", transcriptionRunning: false });
        return "server";
      }
      if (!status.running) {
        set({ browserTranscribeStatus: "" });
        return runBrowser();
      }
    }

    set({ browserTranscribeStatus: "" });
    return runBrowser();
  },

  addManualTranscript: async (text) => {
    await ensureLiveSession(get, set);
    const version = normalizeBibleVersionForApi(get().bibleVersionForSession);
    const id = get().activeSermon!.id;
    await api.addTranscriptChunk(id, text.trim(), version);
    await get().refreshLivePanels();
  },

  clearError: () => set({ error: null }),
}));