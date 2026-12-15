import { SermonRepository } from "../repositories/sermon.repository";
import { TranscriptRepository } from "../repositories/transcript.repository";
import { ScriptureReferenceRepository } from "../repositories/scripture-reference.repository";
import { HighlightRepository } from "../repositories/highlight.repository";
import { ReferenceDetectionService } from "./reference-detection.service";
import { BibleRepository } from "../repositories/bible.repository";
import { config } from "../config";
import type { BibleVersionCode, TranscriptChunkDto } from "../../shared/types";

export class SermonSessionService {
  private pendingChunks = new Map<string, { text: string; timestamp?: string }[]>();
  private flushTimers = new Map<string, NodeJS.Timeout>();
  /** Called as soon as a line is saved, before reference bookkeeping, so the live page updates first. */
  onLine?: (sermonId: string, chunk: TranscriptChunkDto) => void;

  constructor(
    private readonly sermons: SermonRepository,
    private readonly transcripts: TranscriptRepository,
    private readonly references: ScriptureReferenceRepository,
    private readonly detection: ReferenceDetectionService,
    private readonly bible: BibleRepository,
    private readonly highlights: HighlightRepository
  ) {}

  async startSession(sermonId: string) {
    return this.sermons.startSession(sermonId);
  }

  async endSession(sermonId: string) {
    await this.flushTranscript(sermonId);
    this.clearAutosave(sermonId);
    return this.sermons.endSession(sermonId);
  }

  queueTranscriptChunk(sermonId: string, text: string, timestamp?: string) {
    const queue = this.pendingChunks.get(sermonId) ?? [];
    queue.push({ text, timestamp });
    this.pendingChunks.set(sermonId, queue);
    this.scheduleAutosave(sermonId);
  }

  async flushTranscript(sermonId: string) {
    const queue = this.pendingChunks.get(sermonId) ?? [];
    if (!queue.length) return [];

  const saved = await this.transcripts.appendMany(sermonId, queue);
    this.pendingChunks.set(sermonId, []);

    for (const chunk of saved) {
      await this.processDetections(sermonId, chunk.text, undefined);
    }
    return saved;
  }

  async appendTranscriptImmediate(
    sermonId: string,
    text: string,
    timestamp?: string,
    bibleVersion?: string,
    extra?: { language?: string; translation?: string }
  ) {
    const chunk = await this.transcripts.append(sermonId, text, timestamp ? new Date(timestamp) : undefined, extra);
    this.onLine?.(sermonId, chunk);
    const spoken = extra?.translation ? `${text}\n${extra.translation}` : text;
    await this.processDetections(sermonId, spoken, bibleVersion);
    return chunk;
  }

  private scheduleAutosave(sermonId: string) {
    const existing = this.flushTimers.get(sermonId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      void this.flushTranscript(sermonId);
    }, config.autosaveIntervalMs);
    this.flushTimers.set(sermonId, timer);
  }

  private clearAutosave(sermonId: string) {
    const t = this.flushTimers.get(sermonId);
    if (t) clearTimeout(t);
    this.flushTimers.delete(sermonId);
    this.pendingChunks.delete(sermonId);
  }

  private async processDetections(sermonId: string, text: string, bibleVersion?: string) {
    const version = (bibleVersion ?? config.defaultBibleVersion) as BibleVersionCode;
    const detected = this.detection.detectInText(text, version);

    for (const d of detected) {
      const verses = this.bible.lookupByReference(version, d.normalized);
      const verseText = verses.map((v) => v.text).join(" ");
      await this.references.create(sermonId, {
        reference: d.normalized,
        version,
        verseText,
        confidence: d.confidence,
        source: "DETECTED",
      });

      const note = verseText ? `${d.normalized} — ${verseText}` : d.normalized;
      await this.highlights.create(sermonId, "KEY_POINT", note);
      if (verseText) {
        await this.highlights.create(sermonId, "QUOTE", verseText);
      }
    }
  }
}