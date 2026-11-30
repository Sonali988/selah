import { Router } from "express";
import { container } from "../container";
import type { ArchiveFilters } from "../../shared/types";

export const archiveRouter = Router();

archiveRouter.get("/", async (req, res, next) => {
  try {
    const filters: ArchiveFilters = {
      speaker: req.query.speaker ? String(req.query.speaker) : undefined,
      dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
      dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
      scripture: req.query.scripture ? String(req.query.scripture) : undefined,
      keyword: req.query.keyword ? String(req.query.keyword) : undefined,
    };
    const results = await container.sermons.searchArchived(filters);
    res.json(results);
  } catch (e) {
    next(e);
  }
});