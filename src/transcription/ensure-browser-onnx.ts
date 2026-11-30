/**
 * Transformers.js picks onnxruntime-node when `process.release.name === "node"`.
 * Electron's renderer must use onnxruntime-web only (see vite `define` for process.release).
 */

import {
  BROWSER_WHISPER_MODEL_IDS,
  BROWSER_WHISPER_MODEL_PRIMARY,
  browserModelFolder,
} from "@/transcription/whisper-config";

const ORT_WASM_VERSION = "1.14.0";

const REMOTE_HOSTS = ["https://huggingface.co/", "https://hf-mirror.com/"] as const;

let boot: Promise<void> | null = null;
const localModelCache = new Map<string, boolean>();

async function isModelCachedOnDisk(modelId: string): Promise<boolean> {
  const cached = localModelCache.get(modelId);
  if (cached !== undefined) return cached;

  const folder = browserModelFolder(modelId);
  const base = import.meta.env.BASE_URL ?? "/";
  const url = `${base}models/Xenova/${folder}/config.json`.replace(/\/{2,}/g, "/").replace(":/", "://");
  try {
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    if (!res.ok) {
      localModelCache.set(modelId, false);
      return false;
    }
    const text = await res.text();
    const ok = text.trim().startsWith("{");
    localModelCache.set(modelId, ok);
    return ok;
  } catch {
    localModelCache.set(modelId, false);
    return false;
  }
}

/** Prefer base.en if cached; otherwise tiny.en if cached; else download primary. */
export async function resolveBrowserWhisperModelId(): Promise<string> {
  for (const modelId of BROWSER_WHISPER_MODEL_IDS) {
    if (await isModelCachedOnDisk(modelId)) return modelId;
  }
  return BROWSER_WHISPER_MODEL_PRIMARY;
}

export function getConfiguredRemoteHosts(): readonly string[] {
  return REMOTE_HOSTS;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function configureTransformersEnv(env: any): Promise<void> {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_WASM_VERSION}/dist/`;
  env.useBrowserCache = true;
  env.allowLocalModels = true;

  const base = import.meta.env.BASE_URL ?? "./";
  const localPath = `${base}models/`.replace(/\/{2,}/g, "/");
  const modelId = await resolveBrowserWhisperModelId();
  const hasLocal = await isModelCachedOnDisk(modelId);

  env.localModelPath = localPath;
  if (hasLocal) {
    env.allowRemoteModels = false;
  } else {
    env.allowRemoteModels = true;
  }
  env.remoteHost = REMOTE_HOSTS[0];
}

export function ensureBrowserOnnx(): Promise<void> {
  if (boot) return boot;

  boot = (async () => {
    await import("onnxruntime-web");
    const { env } = await import("@xenova/transformers");
    await configureTransformersEnv(env);

    if (!env.backends?.onnx?.wasm) {
      throw new Error(
        "ONNX WebAssembly backend failed to load. Restart the app and try Upload again."
      );
    }
  })();

  return boot;
}