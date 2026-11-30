import fs from "fs";
import path from "path";
import { Router, type Response } from "express";
import multer from "multer";
import { container } from "../container";
import { config } from "../config";
import { evaluateTranscriptionHealth } from "../services/transcription-health.service";

export const transcriptionRouter = Router();

function attachTranscriptHandler(): void {
  if (container.whisper.listenerCount("transcript")) return;
  container.whisper.on(
    "transcript",
    (event: { sermonId: string | null; type: string; text: string; timestamp: string }) => {
      if (!event.sermonId || !event.text.trim()) return;
      if (event.type === "final") {
        void container.session.appendTranscriptImmediate(event.sermonId, event.text, event.timestamp);
      }
    }
  );
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(config.uploadDir, { recursive: true });
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || ".audio";
    cb(null, `sermon-${Date.now()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype.startsWith("audio/") ||
      /\.(mp3|wav|m4a|flac|ogg|webm|mp4|aac)$/i.test(file.originalname);
    cb(null, ok);
  },
});

async function requireServerWhisper(res: Response) {
  const health = await evaluateTranscriptionHealth(true);
  if (!health.ready) {
    res.status(503).json({
      error: health.message,
      code: "TRANSCRIPTION_UNAVAILABLE",
      blockedByPolicy: health.blockedByPolicy,
      clientTranscriptionAvailable: health.clientTranscriptionAvailable,
      health,
    });
    return false;
  }
  return true;
}

transcriptionRouter.post("/start", async (req, res) => {
  const { sermonId, deviceIndex } = req.body as { sermonId: string; deviceIndex?: number };
  if (!sermonId) {
    res.status(400).json({ error: "sermonId required" });
    return;
  }
  if (!(await requireServerWhisper(res))) return;

  attachTranscriptHandler();
  container.whisper.start(sermonId, deviceIndex);
  res.json({ ok: true });
});

transcriptionRouter.post("/file", upload.single("audio"), async (req, res) => {
  const sermonId = (req.body as { sermonId?: string }).sermonId;
  if (!sermonId) {
    res.status(400).json({ error: "sermonId required" });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: "audio file required (field name: audio)" });
    return;
  }
  if (!(await requireServerWhisper(res))) return;

  attachTranscriptHandler();
  container.whisper.transcribeFile(sermonId, req.file.path);
  res.json({ ok: true, file: req.file.originalname, backend: "python" });
});

transcriptionRouter.post("/stop", (_req, res) => {
  container.whisper.stop();
  res.json({ ok: true });
});

transcriptionRouter.get("/status", async (_req, res) => {
  const health = await evaluateTranscriptionHealth();
  res.json({
    running: container.whisper.isRunning(),
    ready: health.ready,
    mode: health.activeMode,
    configuredMode: health.configuredMode,
    message: health.message,
    blockedByPolicy: health.blockedByPolicy,
    clientTranscriptionAvailable: health.clientTranscriptionAvailable,
    lastLog: container.whisper.getLastLog().slice(-500),
  });
});

transcriptionRouter.get("/health", async (req, res) => {
  const force = req.query.force === "1" || req.query.force === "true";
  const health = await evaluateTranscriptionHealth(force);
  res.json(health);
});