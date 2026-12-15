import fs from "fs";
import path from "path";
import { config } from "../config";
import type { ApiKeyStatus, ApiKeysStatus } from "../../shared/types";

function status(key: string): ApiKeyStatus {
  return key ? { set: true, last4: key.slice(-4) } : { set: false };
}

export function apiKeysStatus(): ApiKeysStatus {
  return {
    sarvam: status(config.sarvamApiKey),
    gemini: status(config.geminiApiKey),
    bibleFolder: config.userBibleDir,
  };
}

function writeEnvValue(text: string, name: string, value: string): string {
  const line = `${name}=${value}`;
  const re = new RegExp(`^\\s*${name}\\s*=.*$`, "m");
  if (re.test(text)) return text.replace(re, line);
  return `${text}${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`;
}

/** `undefined` leaves a key unchanged; an empty string removes it. */
export function saveApiKeys(input: { sarvamApiKey?: string; geminiApiKey?: string }): ApiKeysStatus {
  // Keys never contain whitespace; stripping it also keeps a pasted newline from adding lines to the env file.
  const clean = (v: string) => v.replace(/\s+/g, "");
  const updates: [string, string][] = [];
  if (input.sarvamApiKey !== undefined) {
    config.sarvamApiKey = clean(input.sarvamApiKey);
    updates.push(["SARVAM_API_KEY", config.sarvamApiKey]);
    if (!config.speechProviderPinned) config.speechProvider = config.sarvamApiKey ? "sarvam" : "whisper";
  }
  if (input.geminiApiKey !== undefined) {
    config.geminiApiKey = clean(input.geminiApiKey);
    updates.push(["GEMINI_API_KEY", config.geminiApiKey]);
  }
  if (!updates.length) return apiKeysStatus();

  let text = fs.existsSync(config.envFile) ? fs.readFileSync(config.envFile, "utf-8") : "";
  for (const [name, value] of updates) {
    text = writeEnvValue(text, name, value);
    // Server-mic Python reads the key from its environment.
    process.env[name] = value;
  }
  fs.mkdirSync(path.dirname(config.envFile), { recursive: true });
  fs.writeFileSync(config.envFile, text);
  return apiKeysStatus();
}
