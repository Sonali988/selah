import { useEffect, useMemo, useRef, useState } from "react";
import type { ScriptureSearchMatch, TranscriptChunkDto } from "@shared/types";
import { api, liveEventsUrl } from "@/api/client";

export interface FoundVerse {
  match: ScriptureSearchMatch;
  chunkId: string;
  timestamp: string;
}

type LiveEvent =
  | { type: "line"; chunk: TranscriptChunkDto; matches: ScriptureSearchMatch[] }
  | { type: "verses"; lineId: string; matches: ScriptureSearchMatch[] }
  | { type: "ai"; busy: boolean; error?: string | null };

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
 * Verses for every live transcript line. The server pushes each new line with its instant matches,
 * then AI matches a moment later; lines saved before this page opened are matched on request.
 */
export function useLiveVerseDetection(
  sermonId: string | undefined,
  chunks: TranscriptChunkDto[],
  bibleVersion: string,
  hindiVersion: string,
  onPushedLine: (chunk: TranscriptChunkDto) => void
) {
  const [localByChunk, setLocalByChunk] = useState<Record<string, ScriptureSearchMatch[]>>({});
  const [aiByChunk, setAiByChunk] = useState<Record<string, ScriptureSearchMatch[]>>({});
  const [pendingLocalId, setPendingLocalId] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [noBible, setNoBible] = useState(false);
  const [connected, setConnected] = useState(false);

  const localDone = useRef(new Set<string>());
  const chunksRef = useRef(chunks);
  chunksRef.current = chunks;
  const onPushedLineRef = useRef(onPushedLine);
  onPushedLineRef.current = onPushedLine;
  const signature = chunks.map((c) => `${c.id}\t${lineText(c)}`).join("\n");

  useEffect(() => {
    void api
      .transcriptionStatus()
      .then((s) => setAiAvailable(Boolean(s.aiScripture)))
      .catch(() => setAiAvailable(false));
  }, []);

  // Live push from the server, plus whatever it already found for this sermon.
  useEffect(() => {
    localDone.current = new Set();
    setLocalByChunk({});
    setAiByChunk({});
    if (!sermonId) return;

    let closed = false;
    void api
      .liveVerses(sermonId)
      .then((snap) => {
        if (closed) return;
        for (const id of Object.keys(snap.local)) localDone.current.add(id);
        setLocalByChunk((prev) => ({ ...snap.local, ...prev }));
        setAiByChunk((prev) => ({ ...snap.ai, ...prev }));
      })
      .catch(() => undefined);

    const source = new EventSource(liveEventsUrl(sermonId, bibleVersion, hindiVersion));
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (msg) => {
      const event = JSON.parse(msg.data as string) as LiveEvent;
      if (event.type === "line") {
        localDone.current.add(event.chunk.id);
        setLocalByChunk((prev) => ({ ...prev, [event.chunk.id]: event.matches }));
        onPushedLineRef.current(event.chunk);
      } else if (event.type === "verses") {
        setAiByChunk((prev) => ({ ...prev, [event.lineId]: [...(prev[event.lineId] ?? []), ...event.matches] }));
      } else {
        setAiBusy(event.busy);
        if (!event.busy) setAiError(event.error ?? null);
      }
    };
    return () => {
      closed = true;
      source.close();
      setConnected(false);
    };
  }, [sermonId, bibleVersion, hindiVersion]);

  // Lines the server did not push (saved before this page opened): instant matching on request.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const missing = chunksRef.current.filter((c) => c.text.trim() && !localDone.current.has(c.id));
      if (!missing.length) return;
      void (async () => {
        for (const chunk of missing) {
          if (cancelled || localDone.current.has(chunk.id)) continue;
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
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signature, bibleVersion, hindiVersion]);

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

  return { byChunk, found, pendingLocalId, aiBusy, aiAvailable, aiError, noBible, connected };
}
