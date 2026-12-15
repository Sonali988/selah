import { EventEmitter } from "events";
import { ChildProcess } from "child_process";
import { config } from "../config";
import type { WhisperTranscriptEvent } from "../../shared/types";
import { getEffectiveTranscriptionMode, spawnPython, toWslPath } from "./python-runner";
import { languageCodeForSarvam, SERMON_KEYTERMS } from "./sarvam.service";

export class WhisperService extends EventEmitter {
  private process: ChildProcess | null = null;
  private activeSermonId: string | null = null;
  private lastLog = "";

  getLastLog(): string {
    return this.lastLog;
  }

  private wireProcess(child: ChildProcess, sermonId: string): void {
    let buffer = "";

    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const event = JSON.parse(line) as WhisperTranscriptEvent;
          if (!event.text?.trim() && event.type === "final") continue;
          this.emit("transcript", { sermonId: this.activeSermonId, ...event });
        } catch {
          // ignore malformed lines
        }
      }
    });

    child.stderr?.on("data", (data: Buffer) => {
      const line = data.toString();
      this.lastLog = (this.lastLog + line).slice(-4000);
      this.emit("log", line);
    });

    child.on("close", (code) => {
      this.process = null;
      if (code !== 0 && code !== null) {
        this.emit("failed", { sermonId, code, log: this.lastLog });
      }
      this.emit("stopped", sermonId);
    });

    child.on("error", (err) => {
      this.lastLog = `${this.lastLog}\n${err.message}`.slice(-4000);
      this.process = null;
    });
  }

  start(sermonId: string, deviceIndex?: number): void {
    if (this.process) this.stop();

    this.activeSermonId = sermonId;
    this.lastLog = "";

    this.process = spawnPython({
      scriptRelative: "whisper_stream.py",
      scriptArgs: [
        "--model",
        config.whisperModel,
        "--device-index",
        String(deviceIndex ?? -1),
        "--window-seconds",
        String(config.speechProvider === "sarvam" ? config.liveClipMaxSeconds : config.whisperWindowSeconds),
        "--min-seconds",
        String(config.liveClipMinSeconds),
        "--overlap-seconds",
        String(config.whisperOverlapSeconds),
        "--language",
        config.whisperLanguage,
        "--provider",
        config.speechProvider,
        "--sarvam-model",
        config.sarvamModel,
        "--sarvam-mode",
        config.sarvamMode,
        "--sarvam-language",
        languageCodeForSarvam(),
        "--keyterms",
        JSON.stringify(SERMON_KEYTERMS),
      ],
    });
    this.wireProcess(this.process, sermonId);
  }

  stop(): void {
    if (this.process) {
      this.process.kill("SIGTERM");
      this.process = null;
    }
    this.activeSermonId = null;
  }

  isRunning(): boolean {
    return this.process !== null;
  }

  transcribeFile(sermonId: string, audioPath: string): void {
    if (this.process) this.stop();

    this.activeSermonId = sermonId;
    this.lastLog = "";

    const audioArg =
      getEffectiveTranscriptionMode() === "wsl" ? toWslPath(audioPath) : audioPath;
    this.process = spawnPython({
      scriptRelative: "whisper_file.py",
      scriptArgs: ["--model", config.whisperModel, "--language", config.whisperLanguage, audioArg],
    });
    this.wireProcess(this.process, sermonId);
  }
}