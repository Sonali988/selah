/**
 * Lazy-loaded browser Whisper — do not statically import @xenova/transformers
 * (it pulls onnxruntime-web and breaks Vite/Electron on startup).
 */

import { humanizeWhisperLoadError } from "@/transcription/whisper-errors";

export type TranscribeProgressHandler = (status: string) => void;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WhisperPipeline = any;

let transcriberPromise: Promise<WhisperPipeline> | null = null;
let loadedModelId: string | null = null;

function resetTranscriberCache(): void {
  transcriberPromise = null;
  loadedModelId = null;
}

async function getSharedTranscriber(onProgress?: TranscribeProgressHandler): Promise<WhisperPipeline> {
  const { resolveBrowserWhisperModelId } = await import("@/transcription/ensure-browser-onnx");
  const modelId = await resolveBrowserWhisperModelId();

  if (transcriberPromise && loadedModelId === modelId) {
    return transcriberPromise;
  }
  resetTranscriberCache();

  transcriberPromise = (async () => {
    try {
      const { ensureBrowserOnnx, configureTransformersEnv, getConfiguredRemoteHosts } =
        await import("@/transcription/ensure-browser-onnx");
      await ensureBrowserOnnx();
      const { pipeline, env } = await import("@xenova/transformers");

      onProgress?.(
        env.allowRemoteModels === false
          ? `Loading ${modelId} from app folder…`
          : `Loading ${modelId} (first run needs internet)…`
      );

      const load = () => pipeline("automatic-speech-recognition", modelId);

      if (env.allowRemoteModels === false) {
        loadedModelId = modelId;
        return await load();
      }

      let lastError: unknown;
      for (const host of getConfiguredRemoteHosts()) {
        try {
          await configureTransformersEnv(env);
          env.remoteHost = host;
          onProgress?.(`Downloading ${modelId}…`);
          loadedModelId = modelId;
          return await load();
        } catch (e) {
          lastError = e;
          const msg = e instanceof Error ? e.message : String(e);
          if (!msg.includes("<!DOCTYPE") && !msg.includes("Unexpected token '<'")) throw e;
        }
      }
      throw lastError;
    } catch (e) {
      resetTranscriberCache();
      throw new Error(humanizeWhisperLoadError(e));
    }
  })();

  return transcriberPromise;
}

export async function warmBrowserWhisperModel(onProgress?: TranscribeProgressHandler): Promise<void> {
  await getSharedTranscriber(onProgress);
}

function textFromWhisperOutput(output: unknown): string {
  const chunks =
    typeof output === "object" && output !== null && "chunks" in output
      ? (output as { chunks?: { text: string }[] }).chunks
      : undefined;

  if (chunks?.length) {
    const joined = chunks
      .map((c) => c.text?.trim())
      .filter(Boolean)
      .join(" ")
      .trim();
    if (joined) return joined;
  }

  if (typeof output === "object" && output !== null && "text" in output) {
    const t = String((output as { text: string }).text).trim();
    if (t) return t;
  }

  const items = Array.isArray(output) ? output : [output];
  const parts: string[] = [];
  for (const item of items) {
    if (typeof item === "object" && item !== null && "text" in item) {
      const t = String((item as { text: string }).text).trim();
      if (t) parts.push(t);
    }
  }
  return parts.join(" ").trim();
}

async function emitFullTranscript(
  output: unknown,
  onSegment: (text: string) => void | Promise<void>
): Promise<number> {
  const text = textFromWhisperOutput(output);
  if (!text) return 0;
  await onSegment(text);
  return 1;
}

async function transcribeDecodedAudio(
  transcriber: WhisperPipeline,
  file: File,
  onSegment: (text: string) => void | Promise<void>
): Promise<number> {
  const { read_audio } = await import("@xenova/transformers");
  const url = URL.createObjectURL(file);
  try {
    const audio = await read_audio(url, 16_000);
    const output = await transcriber(audio, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
      task: "transcribe",
      language: "english",
    });
    return await emitFullTranscript(output, onSegment);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One mic slice (live room capture). */
export async function transcribeAudioBlobInBrowser(
  blob: Blob,
  onSegment: (text: string) => void | Promise<void>
): Promise<number> {
  const transcriber = await getSharedTranscriber();
  const file = new File([blob], `chunk.${blob.type.includes("webm") ? "webm" : "audio"}`, {
    type: blob.type || "audio/webm",
  });
  return transcribeDecodedAudio(transcriber, file, onSegment);
}

/** Returns how many transcript lines were saved. */
export async function transcribeAudioFileInBrowser(
  file: File,
  onSegment: (text: string) => void | Promise<void>,
  onProgress?: TranscribeProgressHandler
): Promise<number> {
  onProgress?.("Preparing transcription…");
  const transcriber = await getSharedTranscriber(onProgress);
  onProgress?.(`Decoding "${file.name}"…`);
  onProgress?.("Transcribing…");
  return transcribeDecodedAudio(transcriber, file, onSegment);
}