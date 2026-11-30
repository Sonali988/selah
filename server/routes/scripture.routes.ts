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

scriptureRouter.post("/find", async (req, res, next) => {
  try {
    const { text, version } = req.body as { text: string; version?: string };
    const result = await container.scriptureSearch.findScriptureFromTranscript(text, version);
    res.json(result);
  } catch (e) {
    next(e);
  }
});