import fs from "fs";
import path from "path";
import { config } from "./config";
import { createApp } from "./app";

const dataDir = path.dirname(config.databaseUrl.replace("file:", ""));
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(config.bibleDataDir, { recursive: true });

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

app.listen(config.port, () => {
  console.log(`Sermon Assistant API listening on http://127.0.0.1:${config.port}`);
});