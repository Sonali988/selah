import { Router } from "express";
import { container } from "../container";

export const scriptureRouter = Router();

scriptureRouter.get("/versions", (_req, res) => {
  res.json(container.scriptureSearch.listVersions());
});

scriptureRouter.get("/lookup", (req, res, next) => {
  try {
    const reference = String(req.query.reference ?? "");
    const version = req.query.version ? String(req.query.version) : undefined;
    const results = container.scriptureSearch.lookupReference(reference, version);
    res.json(results);
  } catch (e) {
    next(e);
  }
});

scriptureRouter.get("/search", (req, res, next) => {
  try {
    const q = String(req.query.q ?? "");
    const version = req.query.version ? String(req.query.version) : undefined;
    const results = container.scriptureSearch.searchText(q, version);
    res.json(results);
  } catch (e) {
    next(e);
  }
});

scriptureRouter.post("/suggest", (req, res, next) => {
  try {
    const { text, version, hindiVersion, mode } = req.body as {
      text?: string;
      version?: string;
      hindiVersion?: string;
      mode?: "live" | "find";
    };
    const result = container.scriptureSearch.suggestFromTranscript(String(text ?? ""), {
      version,
      hindiVersion,
      mode: mode === "find" ? "find" : "live",
    });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

scriptureRouter.post("/ai-detect", async (req, res, next) => {
  try {
    const { lines, version, hindiVersion } = req.body as {
      lines?: { id: string; text: string; isNew?: boolean }[];
      version?: string;
      hindiVersion?: string;
    };
    const result = await container.aiScripture.detect(
      (lines ?? []).map((l) => ({ id: String(l.id), text: String(l.text ?? ""), isNew: Boolean(l.isNew) })),
      { version, hindiVersion }
    );
    res.json(result);
  } catch (e) {
    next(e);
  }
});

scriptureRouter.post("/ai-find", async (req, res, next) => {
  try {
    const { text, version, hindiVersion } = req.body as { text?: string; version?: string; hindiVersion?: string };
    res.json(await container.aiScripture.find(String(text ?? ""), { version, hindiVersion }));
  } catch (e) {
    next(e);
  }
});

scriptureRouter.post("/find", async (req, res, next) => {
  try {
    const { text, version } = req.body as { text: string; version?: string };
    const result = await container.scriptureSearch.findScriptureFromTranscript(text, version);
    res.json(result);
  } catch (e) {
    next(e);
  }
});