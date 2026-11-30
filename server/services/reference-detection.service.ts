import { BibleRepository } from "../repositories/bible.repository";

const REFERENCE_PATTERNS = [
  /\b(\d?\s?[1-3]?\s?[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s+(\d+)\s*:\s*(\d+)(?:\s*[-–]\s*(\d+))?\b/g,
  /\b(\d?\s?[1-3]?\s?[A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(\d+)\s+(\d+)\b/g,
  /\b(Psalm|Psalms|Ps)\s+(\d+)(?!\s*:)\b/gi,
  /\bfrom\s+([1-3]?\s?[A-Za-z]+)\s+chapter\s+(\d+)\b/gi,
];

export interface DetectedReference {
  raw: string;
  normalized: string;
  confidence: number;
}

export class ReferenceDetectionService {
  constructor(private readonly bibleRepo: BibleRepository) {}

  detectInText(text: string): DetectedReference[] {
    const found = new Map<string, DetectedReference>();

    for (const pattern of REFERENCE_PATTERNS) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const raw = match[0];
        const normalized = this.normalizeMatch(match, raw);
        if (!normalized) continue;

        const parsed = this.bibleRepo.parseReference(normalized);
        const confidence = parsed ? 0.95 : 0.7;

        if (!found.has(normalized)) {
          found.set(normalized, { raw, normalized, confidence });
        }
      }
    }

    return [...found.values()];
  }

  private normalizeMatch(match: RegExpExecArray, raw: string): string | null {
    if (/^from\b/i.test(raw)) {
      const book = match[1]?.trim();
      const chapter = match[2];
      return book && chapter ? `${book} ${chapter}:1` : null;
    }
    if (/^(Psalm|Psalms|Ps)\s+\d+$/i.test(raw.trim())) {
      const psMatch = /^(\w+)\s+(\d+)$/i.exec(raw.trim());
      if (psMatch) return `Psalm ${psMatch[2]}:1`;
    }
    const spacedVerse = /^(\d?\s?[1-3]?\s?[A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(\d+)\s+(\d+)$/i.exec(
      raw.trim()
    );
    if (spacedVerse) {
      const book = spacedVerse[1]?.trim();
      const ch = spacedVerse[2];
      const v = spacedVerse[3];
      if (book && ch && v) return `${book} ${ch}:${v}`;
    }
    return raw.replace(/\s+/g, " ").trim();
  }
}