import express from "express";
import cors from "cors";
import { sermonsRouter } from "./routes/sermons.routes";
import { scriptureRouter } from "./routes/scripture.routes";
import { archiveRouter } from "./routes/archive.routes";
import { exportRouter } from "./routes/export.routes";
import { transcriptionRouter } from "./routes/transcription.routes";
import { settingsRouter } from "./routes/settings.routes";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "sermon-assistant" });
  });

  app.use("/api/sermons", sermonsRouter);
  app.use("/api/scripture", scriptureRouter);
  app.use("/api/archive", archiveRouter);
  app.use("/api/export", exportRouter);
  app.use("/api/transcription", transcriptionRouter);
  app.use("/api/settings", settingsRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Server error" });
  });

  return app;
}