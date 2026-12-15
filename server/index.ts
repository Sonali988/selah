import fs from "fs";
import path from "path";
import { config } from "./config";
import { createApp } from "./app";
import { container } from "./container";
import { initSqlite } from "./db/sqlite";

const dataDir = path.dirname(config.databaseUrl.replace("file:", ""));
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(config.userBibleDir, { recursive: true });

import { evaluateTranscriptionHealth } from "./services/transcription-health.service";

const app = createApp();
void evaluateTranscriptionHealth(true).then((h) => {
  if (h.ready) {
    console.log(`Transcription: ready (${h.activeMode})`);
  } else {
    console.log(`Transcription: ${h.message}`);
    console.log("Laptop mic / upload use browser Whisper (npm run cache:whisper-model for offline model).");
  }
});

void initSqlite().then(() => {
  const onListening = () => {
    console.log(`Sermon Assistant API listening on http://${config.host ?? "127.0.0.1"}:${config.port}`);
    setTimeout(() => {
      container.scriptureSearch.warmIndexes();
      console.log(`Scripture search ready (${config.defaultBibleVersion} + ${config.hindiBibleVersion})`);
      console.log(
        `Speech: ${config.speechProvider === "sarvam" ? `Sarvam ${config.sarvamModel} (${config.sarvamMode})` : `local Whisper ${config.whisperModel}`}` +
          ` · AI verse finder: ${config.geminiApiKey ? config.geminiModel : "off (no GEMINI_API_KEY)"}`
      );
    }, 0);
  };
  if (config.host) app.listen(config.port, config.host, onListening);
  else app.listen(config.port, onListening);
});
