import { Router } from "express";
import { apiKeysStatus, saveApiKeys } from "../services/api-keys.service";

export const settingsRouter = Router();

settingsRouter.get("/keys", (_req, res) => {
  res.json(apiKeysStatus());
});

settingsRouter.put("/keys", (req, res) => {
  const body = (req.body ?? {}) as { sarvamApiKey?: unknown; geminiApiKey?: unknown };
  const pick = (v: unknown) => (typeof v === "string" ? v : undefined);
  res.json(saveApiKeys({ sarvamApiKey: pick(body.sarvamApiKey), geminiApiKey: pick(body.geminiApiKey) }));
});
