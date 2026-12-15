import type { Response } from "express";
import type { BibleVersionCode, ScriptureSearchMatch, TranscriptChunkDto } from "../../shared/types";
import { config } from "../config";
import type { AiScriptureService } from "./ai-scripture.service";
import type { ScriptureSearchService } from "./scripture-search.service";

/** Pushed to the live page over server-sent events. */
export type LiveEvent =
  | { type: "line"; chunk: TranscriptChunkDto; matches: ScriptureSearchMatch[] }
  | { type: "verses"; lineId: string; matches: ScriptureSearchMatch[] }
  | { type: "ai"; busy: boolean; error?: string | null };

type SermonState = {
  clients: Set<Response>;
  version: BibleVersionCode;
  hindiVersion: BibleVersionCode;
  lines: { id: string; text: string }[];
  aiDone: Set<string>;
  aiBusy: boolean;
  local: Map<string, ScriptureSearchMatch[]>;
  ai: Map<string, ScriptureSearchMatch[]>;
};

/** Earlier lines sent with the new ones so the AI can resolve a reference split across lines. */
const AI_CONTEXT_LINES = 6;
const KEEP_LINES = 40;

function lineText(chunk: TranscriptChunkDto): string {
  return chunk.translation ? `${chunk.text}\n${chunk.translation}` : chunk.text;
}

/**
 * Finds verses the moment a transcript line is saved and pushes the line plus its verses to every
 * open live page, so nothing waits on polling. AI results follow a couple of seconds later.
 */
export class LiveVerseService {
  private sermons = new Map<string, SermonState>();

  constructor(
    private readonly scripture: ScriptureSearchService,
    private readonly ai: AiScriptureService
  ) {}

  private state(sermonId: string): SermonState {
    let s = this.sermons.get(sermonId);
    if (!s) {
      s = {
        clients: new Set(),
        version: config.defaultBibleVersion,
        hindiVersion: config.hindiBibleVersion,
        lines: [],
        aiDone: new Set(),
        aiBusy: false,
        local: new Map(),
        ai: new Map(),
      };
      this.sermons.set(sermonId, s);
    }
    return s;
  }

  subscribe(sermonId: string, res: Response, versions: { version?: string; hindiVersion?: string }): void {
    const s = this.state(sermonId);
    if (versions.version) s.version = versions.version.toUpperCase();
    if (versions.hindiVersion) s.hindiVersion = versions.hindiVersion.toUpperCase();

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write(": connected\n\n");
    s.clients.add(res);
    this.send(res, { type: "ai", busy: s.aiBusy });

    const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
    res.on("close", () => {
      clearInterval(ping);
      s.clients.delete(res);
    });
  }

  /** Verses found since the server started, for a page that opens mid-sermon. */
  snapshot(sermonId: string) {
    const s = this.sermons.get(sermonId);
    return {
      local: Object.fromEntries(s?.local ?? []),
      ai: Object.fromEntries(s?.ai ?? []),
    };
  }

  onLine(sermonId: string, chunk: TranscriptChunkDto): void {
    const s = this.state(sermonId);
    const text = lineText(chunk);
    let matches: ScriptureSearchMatch[] = [];
    try {
      matches = this.scripture
        .suggestFromTranscript(text, { version: s.version, hindiVersion: s.hindiVersion, mode: "live" })
        .suggestions.flatMap((c) => c.matches);
    } catch (e) {
      console.warn("Live verse match failed:", e instanceof Error ? e.message : e);
    }
    s.local.set(chunk.id, matches);
    this.broadcast(s, { type: "line", chunk, matches });

    s.lines.push({ id: chunk.id, text });
    if (s.lines.length > KEEP_LINES) s.lines.splice(0, s.lines.length - KEEP_LINES);
    void this.runAi(s);
  }

  private async runAi(s: SermonState): Promise<void> {
    if (s.aiBusy || !this.ai.available()) return;
    const firstNew = s.lines.findIndex((l) => !s.aiDone.has(l.id));
    if (firstNew === -1) return;

    const window = s.lines.slice(Math.max(0, firstNew - AI_CONTEXT_LINES));
    const newIds = window.filter((l) => !s.aiDone.has(l.id)).map((l) => l.id);
    s.aiBusy = true;
    this.broadcast(s, { type: "ai", busy: true });

    let error: string | null = null;
    try {
      const result = await this.ai.detect(
        window.map((l) => ({ ...l, isNew: !s.aiDone.has(l.id) })),
        { version: s.version, hindiVersion: s.hindiVersion }
      );
      error = result.error ?? null;
      const byLine = new Map<string, ScriptureSearchMatch[]>();
      for (const r of result.results) byLine.set(r.lineId, [...(byLine.get(r.lineId) ?? []), r.match]);
      for (const [lineId, matches] of byLine) {
        s.ai.set(lineId, [...(s.ai.get(lineId) ?? []), ...matches]);
        this.broadcast(s, { type: "verses", lineId, matches });
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      for (const id of newIds) s.aiDone.add(id);
      s.aiBusy = false;
      this.broadcast(s, { type: "ai", busy: false, error });
    }
    // Lines that arrived while the AI was busy go out together in the next request.
    void this.runAi(s);
  }

  private broadcast(s: SermonState, event: LiveEvent): void {
    for (const res of s.clients) this.send(res, event);
  }

  private send(res: Response, event: LiveEvent): void {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }
}
