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

/** Server-sent events: each new line with its verses, then AI verses as they arrive. */
sermonsRouter.get("/:id/live-events", (req, res) => {
  container.liveVerses.subscribe(req.params.id!, res, {
    version: req.query.version ? String(req.query.version) : undefined,
    hindiVersion: req.query.hindiVersion ? String(req.query.hindiVersion) : undefined,
  });
});

sermonsRouter.get("/:id/live-verses", (req, res) => {
  res.json(container.liveVerses.snapshot(req.params.id!));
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

sermonsRouter.post("/:id/references", async (req, res, next) => {
  try {
    const sermonId = req.params.id!;
    const { reference, version, verseText, confidence } = req.body as {
      reference?: string;
      version?: string;
      verseText?: string;
      confidence?: number;
    };
    if (!reference?.trim()) {
      res.status(400).json({ error: "reference required" });
      return;
    }
    const before = await container.references.listBySermon(sermonId);
    const saved = await container.references.create(sermonId, {
      reference: reference.trim(),
      version,
      verseText,
      confidence,
      source: "SEMANTIC",
    });
    const already = before.some((r) => r.reference === saved.reference && r.version === saved.version);
    if (!already) {
      const note = saved.verseText ? `${saved.reference} — ${saved.verseText}` : saved.reference;
      await container.highlights.create(sermonId, "QUOTE", note);
    }
    res.status(already ? 200 : 201).json(saved);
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