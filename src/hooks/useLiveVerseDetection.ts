import { useEffect, useMemo, useRef, useState } from "react";
import type { ScriptureSearchMatch, TranscriptChunkDto } from "@shared/types";
import { api } from "@/api/client";

export interface FoundVerse {
  match: ScriptureSearchMatch;
  chunkId: string;
  timestamp: string;
}

/** How many earlier lines go to the AI as context for the new ones. */
const AI_CONTEXT_LINES = 6;
/** On opening a sermon that already has lines, only the last few are sent to the AI. */
const AI_BACKFILL_LINES = 3;

export function lineText(chunk: TranscriptChunkDto): string {
  return chunk.translation ? `${chunk.text}\n${chunk.translation}` : chunk.text;
}

function startOf(reference: string): string {
  return reference.split("-")[0]!;
}

/** Spoken references first, then by confidence; one entry per verse start. */
function mergeMatches(lists: ScriptureSearchMatch[][]): ScriptureSearchMatch[] {
  const byStart = new Map<string, ScriptureSearchMatch>();
  for (const m of lists.flat()) {
    const key = startOf(m.reference);
    const prev = byStart.get(key);
    if (!prev) {
      byStart.set(key, m);
      continue;
    }
    const better =
      (m.matchType === "reference" && prev.matchType !== "reference") ||
      (m.matchType === prev.matchType && m.confidence > prev.confidence) ||
      // A range ("Acts 4:9-10") says more than its first verse.
      (m.reference.includes("-") && !prev.reference.includes("-") && prev.matchType !== "reference");
    if (better) byStart.set(key, m);
  }
  return [...byStart.values()].sort(
    (a, b) => Number(b.matchType === "reference") - Number(a.matchType === "reference") || b.confidence - a.confidence
  );
}

/**
 * Finds verses for every live transcript line: instant word/reference matching per line, plus the
 * AI verse finder (Gemini) over a rolling window for paraphrases and misheard citations.
 */
export function useLiveVerseDetection(
  chunks: TranscriptChunkDto[],
  bibleVersion: string,
  hindiVersion: string
) {
  const [localByChunk, setLocalByChunk] = useState<Record<string, ScriptureSearchMatch[]>>({});
  const [aiByChunk, setAiByChunk] = useState<Record<string, ScriptureSearchMatch[]>>({});
  const [pendingLocalId, setPendingLocalId] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [noBible, setNoBible] = useState(false);
  const [aiTick, setAiTick] = useState(0);

  const localDone = useRef(new Set<string>());
  const aiDone = useRef<Set<string> | null>(null);
  const aiInFlight = useRef(false);
  const chunksRef = useRef(chunks);
  chunksRef.current = chunks;
  const signature = chunks.map((c) => `${c.id}\t${lineText(c)}`).join("\n");

  useEffect(() => {
    void api
      .transcriptionStatus()
      .then((s) => setAiAvailable(Boolean(s.aiScripture)))
      .catch(() => setAiAvailable(false));
  }, []);

  useEffect(() => {
    localDone.current = new Set();
    aiDone.current = null;
    setLocalByChunk({});
    setAiByChunk({});
  }, [bibleVersion, hindiVersion]);

  // Instant matching, one request per new line.
  useEffect(() => {
    let cancelled = false;
    const missing = chunksRef.current.filter((c) => c.text.trim() && !localDone.current.has(c.id));
    if (!missing.length) return;

    void (async () => {
      for (const chunk of missing) {
        if (cancelled) return;
        setPendingLocalId(chunk.id);
        try {
          const result = await api.suggestScripture(lineText(chunk), {
            version: bibleVersion,
            hindiVersion,
            mode: "live",
          });
          if (cancelled) return;
          localDone.current.add(chunk.id);
          if (!result.bibleAvailable) {
            setNoBible(true);
            for (const rest of missing) localDone.current.add(rest.id);
            break;
          }
          setNoBible(false);
          setLocalByChunk((prev) => ({ ...prev, [chunk.id]: result.suggestions.flatMap((s) => s.matches) }));
        } catch {
          if (!cancelled) localDone.current.add(chunk.id);
        }
      }
      if (!cancelled) setPendingLocalId(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [signature, bibleVersion, hindiVersion]);

  // AI finder: one request at a time over the newest lines, with earlier lines as context.
  useEffect(() => {
    if (!aiAvailable || aiInFlight.current) return;
    const all = chunksRef.current.filter((c) => c.text.trim());
    if (!all.length) return;
    if (aiDone.current === null) {
      aiDone.current = new Set(all.slice(0, -AI_BACKFILL_LINES).map((c) => c.id));
    }
    const done = aiDone.current;
    const firstNew = all.findIndex((c) => !done.has(c.id));
    if (firstNew === -1) return;

    const window = all.slice(Math.max(0, firstNew - AI_CONTEXT_LINES));
    const newIds = window.filter((c) => !done.has(c.id)).map((c) => c.id);
    aiInFlight.current = true;
    setAiBusy(true);

    void api
      .aiDetectScripture(
        window.map((c) => ({ id: c.id, text: lineText(c), isNew: !done.has(c.id) })),
        { version: bibleVersion, hindiVersion }
      )
      .then((result) => {
        setAiError(result.error ?? null);
        if (!result.results.length) return;
        setAiByChunk((prev) => {
          const next = { ...prev };
          for (const r of result.results) next[r.lineId] = [...(next[r.lineId] ?? []), r.match];
          return next;
        });
      })
      .catch((e: unknown) => setAiError(e instanceof Error ? e.message : "AI verse finder failed"))
      .finally(() => {
        for (const id of newIds) done.add(id);
        aiInFlight.current = false;
        setAiBusy(false);
        setAiTick((t) => t + 1);
      });
  }, [signature, aiAvailable, aiTick, bibleVersion, hindiVersion]);

  const byChunk = useMemo(() => {
    const out: Record<string, ScriptureSearchMatch[]> = {};
    for (const c of chunks) {
      const merged = mergeMatches([localByChunk[c.id] ?? [], aiByChunk[c.id] ?? []]);
      if (merged.length) out[c.id] = merged;
    }
    return out;
  }, [chunks, localByChunk, aiByChunk]);

  /** Every verse found this session, newest line first, each verse once. */
  const found = useMemo(() => {
    const seen = new Set<string>();
    const list: FoundVerse[] = [];
    for (const c of [...chunks].reverse()) {
      for (const match of byChunk[c.id] ?? []) {
        const key = startOf(match.reference);
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ match, chunkId: c.id, timestamp: c.timestamp });
      }
    }
    return list;
  }, [chunks, byChunk]);

  return { byChunk, found, pendingLocalId, aiBusy, aiAvailable, aiError, noBible };
}
