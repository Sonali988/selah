import { Router } from "express";
import { container } from "../container";

export const sermonsRouter = Router();

sermonsRouter.get("/", async (_req, res, next) => {
  try {
    const list = await container.sermons.list();
    res.json(list);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.post("/", async (req, res, next) => {
  try {
    const created = await container.sermons.create(req.body);
    res.status(201).json(created);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.get("/:id", async (req, res, next) => {
  try {
    const sermon = await container.sermons.findById(req.params.id!);
    if (!sermon) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(sermon);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.patch("/:id", async (req, res, next) => {
  try {
    const updated = await container.sermons.update(req.params.id!, req.body);
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.post("/:id/start", async (req, res, next) => {
  try {
    const sermon = await container.session.startSession(req.params.id!);
    res.json(sermon);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.post("/:id/end", async (req, res, next) => {
  try {
    const sermon = await container.session.endSession(req.params.id!);
    res.json(sermon);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.post("/:id/archive", async (req, res, next) => {
  try {
    const sermon = await container.sermons.archive(req.params.id!);
    res.json(sermon);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.get("/:id/transcript", async (req, res, next) => {
  try {
    const chunks = await container.transcripts.listBySermon(req.params.id!);
    res.json(chunks);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.post("/:id/transcript", async (req, res, next) => {
  try {
    const { text, timestamp, bibleVersion } = req.body as {
      text: string;
      timestamp?: string;
      bibleVersion?: string;
    };
    const chunk = await container.session.appendTranscriptImmediate(
      req.params.id!,
      text,
      timestamp,
      bibleVersion
    );
    res.status(201).json(chunk);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.get("/:id/references", async (req, res, next) => {
  try {
    const refs = await container.references.listBySermon(req.params.id!);
    res.json(refs);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.get("/:id/highlights", async (req, res, next) => {
  try {
    const list = await container.highlights.listBySermon(req.params.id!);
    res.json(list);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.post("/:id/highlights", async (req, res, next) => {
  try {
    const { type, content, chunkId, startOffset, endOffset } = req.body;
    const h = await container.highlights.create(req.params.id!, type, content, {
      chunkId,
      startOffset,
      endOffset,
    });
    res.status(201).json(h);
  } catch (e) {
    next(e);
  }
});

sermonsRouter.delete("/highlights/:highlightId", async (req, res, next) => {
  try {
    await container.highlights.delete(req.params.highlightId!);
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});