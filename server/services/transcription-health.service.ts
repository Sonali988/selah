import fs from "fs";
import path from "path";
import { config } from "../config";
import {
  runPythonCheckForMode,
  setRuntimeTranscriptionMode,
  type TranscriptionMode,
} from "./python-runner";

export interface TranscriptionHealth {
  /** Server Python Faster-Whisper (optional Start server mic / server upload). */
  ready: boolean;
  configuredMode: TranscriptionMode;
  activeMode: TranscriptionMode;
  autoWslFallback: boolean;
  blockedByPolicy: boolean;
  message: string;
  /** Browser Whisper: Listen (laptop mic) + Upload in the app. */
  clientTranscriptionAvailable: boolean;
  details?: unknown;
}

let lastHealth: TranscriptionHealth | null = null;

const WHISPER_CHECK_NAMES = new Set([
  "numpy",
  "ctranslate2",
  "faster_whisper",
  "sounddevice",
  "pyav_decode",
]);

function isPolicyBlockMessage(msg: string): boolean {
  const e = msg.toLowerCase();
  return e.includes("application control") || e.includes("dll load failed");
}

/** App Control on optional semantic search must not disable file/mic Whisper. */
function parseBlocked(details: unknown): boolean {
  if (!details || typeof details !== "object") return false;
  const checks = (details as { checks?: { name?: string; error?: string; hint?: string }[] }).checks;
  if (!checks) return false;
  return checks.some((c) => {
    if (!c.name || !WHISPER_CHECK_NAMES.has(c.name)) return false;
    return isPolicyBlockMessage(c.error ?? c.hint ?? "");
  });
}

function describeFailedChecks(details: unknown): string | null {
  if (!details || typeof details !== "object") return null;
  const checks = (details as { checks?: { name?: string; ok?: boolean; hint?: string; error?: string }[] })
    .checks;
  if (!checks) return null;
  const failed = checks.filter((c) => c.name && WHISPER_CHECK_NAMES.has(c.name) && !c.ok);
  if (!failed.length) return null;
  const first = failed[0]!;
  return first.hint ?? first.error ?? null;
}

function parseSemanticBlocked(details: unknown): boolean {
  if (!details || typeof details !== "object") return false;
  const checks = (details as { checks?: { name?: string; error?: string; hint?: string }[] }).checks;
  if (!checks) return false;
  return checks.some((c) => {
    if (c.name !== "sentence_transformers") return false;
    return isPolicyBlockMessage(c.error ?? c.hint ?? "");
  });
}

export async function evaluateTranscriptionHealth(force = false): Promise<TranscriptionHealth> {
  if (lastHealth && !force) return lastHealth;

  const configured = config.transcriptionMode;

  if (!fs.existsSync(path.join(config.pythonDir, "check_deps.py"))) {
    lastHealth = {
      ready: false,
      configuredMode: configured,
      activeMode: configured,
      autoWslFallback: false,
      blockedByPolicy: false,
      message: "Server mic is not part of this installed version. Use Listen (laptop mic) in Live.",
      clientTranscriptionAvailable: true,
    };
    return lastHealth;
  }
  let autoWsl = false;

  const primary = await runPythonCheckForMode(configured);
  let details: unknown = null;
  try {
    details = JSON.parse(primary.raw);
  } catch {
    details = { raw: primary.raw };
  }

  const blocked = parseBlocked(details);

  const semanticBlocked = parseSemanticBlocked(details);

  if (primary.ok && !blocked) {
    setRuntimeTranscriptionMode(configured);
    lastHealth = {
      ready: true,
      configuredMode: configured,
      activeMode: configured,
      autoWslFallback: false,
      blockedByPolicy: semanticBlocked,
      message: semanticBlocked
        ? `Python Whisper ready for upload/mic (${configured}). Semantic search is limited (App Control blocked torch).`
        : `Python Whisper ready (${configured})`,
      clientTranscriptionAvailable: true,
      details,
    };
    return lastHealth;
  }

  if (primary.ok && blocked) {
    setRuntimeTranscriptionMode(configured);
    lastHealth = {
      ready: false,
      configuredMode: configured,
      activeMode: configured,
      autoWslFallback: false,
      blockedByPolicy: true,
      message:
        "Windows App Control blocked Python Whisper DLLs. Use browser upload or set up WSL in Settings.",
      clientTranscriptionAvailable: true,
      details,
    };
    return lastHealth;
  }

  if (configured === "local" && !primary.ok) {
    const wsl = await runPythonCheckForMode("wsl");
    let wslDetails: unknown = null;
    try {
      wslDetails = JSON.parse(wsl.raw);
    } catch {
      wslDetails = { raw: wsl.raw };
    }
    if (wsl.ok) {
      setRuntimeTranscriptionMode("wsl");
      autoWsl = true;
      lastHealth = {
        ready: true,
        configuredMode: configured,
        activeMode: "wsl",
        autoWslFallback: true,
        blockedByPolicy: blocked,
        message:
          "Windows blocked local Python DLLs; automatically using WSL. Add TRANSCRIPTION_MODE=wsl to .env to silence this.",
        clientTranscriptionAvailable: true,
        details: wslDetails,
      };
      return lastHealth;
    }
  }

  setRuntimeTranscriptionMode(configured);
  const checkHint = describeFailedChecks(details);
  const clientOk = true;
  lastHealth = {
    ready: false,
    configuredMode: configured,
    activeMode: configured,
    autoWslFallback: false,
    blockedByPolicy: blocked,
    message: blocked
      ? "Windows App Control blocked Python Whisper. Use Listen (laptop mic) or Upload in Live."
      : checkHint
        ? `Server mic optional — ${checkHint} Live → Listen (laptop mic) works without Python.`
        : "Server Python Whisper unavailable. Use Listen (laptop mic) or Upload in Live.",
    clientTranscriptionAvailable: clientOk,
    details,
  };
  return lastHealth;
}

export function getCachedTranscriptionHealth(): TranscriptionHealth | null {
  return lastHealth;
}