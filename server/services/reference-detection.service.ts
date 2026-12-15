import type { BibleVersionCode } from "../../shared/types";
import { config } from "../config";
import { BibleRepository } from "../repositories/bible.repository";

/**
 * Spoken book names the listener commonly misspells, keyed without spaces.
 * Values are lowercase book names as stored in the Bible file.
 */
const SPOKEN_BOOKS: Record<string, string> = {
  exoders: "exodus",
  exodders: "exodus",
  exodder: "exodus",
  exodous: "exodus",
  hebrew: "hebrews",
  colosians: "colossians",
  colossian: "colossians",
  collosians: "colossians",
  revelations: "revelation",
  phillipians: "philippians",
  philipians: "philippians",
  sam: "psalms",
  psalm: "psalms",
  ps: "psalms",
  gen: "genesis",
  genisis: "genesis",
  rev: "revelation",
  matt: "matthew",
  mathew: "matthew",
  "1peter": "1 peter",
  "2peter": "2 peter",
  "1john": "1 john",
  "2john": "2 john",
  "3john": "3 john",
  "1sam": "1 samuel",
  "2sam": "2 samuel",
  "1samuel": "1 samuel",
  "2samuel": "2 samuel",
  "1cor": "1 corinthians",
  "2cor": "2 corinthians",
  "1corinthians": "1 corinthians",
  "2corinthians": "2 corinthians",
};

/** Hindi (BSI) book names and common spoken forms → English book name. */
const HINDI_BOOKS: [string, string][] = [
  ["उत्पत्ति", "Genesis"], ["उत्पति", "Genesis"], ["निर्गमन", "Exodus"], ["लैव्यव्यवस्था", "Leviticus"],
  ["गिनती", "Numbers"], ["व्यवस्थाविवरण", "Deuteronomy"], ["यहोशू", "Joshua"], ["न्यायियों", "Judges"],
  ["रूत", "Ruth"], ["शमूएल", "Samuel"], ["राजाओं", "Kings"], ["राजा", "Kings"], ["इतिहास", "Chronicles"],
  ["एज्रा", "Ezra"], ["नहेम्याह", "Nehemiah"], ["एस्तेर", "Esther"], ["अय्यूब", "Job"],
  ["भजन संहिता", "Psalms"], ["भजनसंहिता", "Psalms"], ["भजन", "Psalms"], ["नीतिवचन", "Proverbs"],
  ["सभोपदेशक", "Ecclesiastes"], ["श्रेष्ठगीत", "Song of Solomon"], ["यशायाह", "Isaiah"],
  ["यिर्मयाह", "Jeremiah"], ["विलापगीत", "Lamentations"], ["यहेजकेल", "Ezekiel"], ["दानिय्येल", "Daniel"],
  ["होशे", "Hosea"], ["योएल", "Joel"], ["आमोस", "Amos"], ["ओबद्याह", "Obadiah"], ["योना", "Jonah"],
  ["मीका", "Micah"], ["नहूम", "Nahum"], ["हबक्कूक", "Habakkuk"], ["सपन्याह", "Zephaniah"],
  ["हाग्गै", "Haggai"], ["जकर्याह", "Zechariah"], ["मलाकी", "Malachi"], ["मत्ती", "Matthew"],
  ["मरकुस", "Mark"], ["लूका", "Luke"], ["यूहन्ना", "John"], ["प्रेरितों के काम", "Acts"],
  ["प्रेरितों", "Acts"], ["रोमियों", "Romans"], ["रोमियो", "Romans"], ["कुरिन्थियों", "Corinthians"],
  ["कुरिन्थियो", "Corinthians"], ["गलातियों", "Galatians"], ["इफिसियों", "Ephesians"],
  ["फिलिप्पियों", "Philippians"], ["कुलुस्सियों", "Colossians"], ["थिस्सलुनीकियों", "Thessalonians"],
  ["तीमुथियुस", "Timothy"], ["तीतुस", "Titus"], ["फिलेमोन", "Philemon"], ["इब्रानियों", "Hebrews"],
  ["इब्रानियो", "Hebrews"], ["याकूब", "James"], ["पतरस", "Peter"], ["यहूदा", "Jude"],
  ["प्रकाशितवाक्य", "Revelation"], ["प्रकाशित वाक्य", "Revelation"],
].sort((a, b) => b[0]!.length - a[0]!.length) as [string, string][];

const HINDI_ORDINALS: [RegExp, string][] = [
  [/(?<![\p{L}\p{M}])(पहला|पहली|प्रथम)(?![\p{L}\p{M}])/gu, "1"],
  [/(?<![\p{L}\p{M}])(दूसरा|दूसरी|द्वितीय)(?![\p{L}\p{M}])/gu, "2"],
  [/(?<![\p{L}\p{M}])(तीसरा|तीसरी|तृतीय)(?![\p{L}\p{M}])/gu, "3"],
];

function toLatinReferenceText(text: string): string {
  let out = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  for (const [pattern, n] of HINDI_ORDINALS) out = out.replace(pattern, n);
  for (const [hindi, english] of HINDI_BOOKS) {
    out = out.split(hindi).join(` ${english} `);
  }
  // "9 से 10 तक" → "9 to 10"
  out = out
    .replace(/(\d)\s*से\s*(\d)/g, "$1 to $2")
    .replace(/(?<![\p{L}\p{M}])तक(?![\p{L}\p{M}])/gu, " ");
  // "3 अध्याय 16 वचन" / "अध्याय 3 पद 16"
  return out.replace(/(?<![\p{L}\p{M}])(अध्याय|वचन|पद|आयत|आयतें|वचनों)(?![\p{L}\p{M}])/gu, " ");
}

/** "Acts chapter 4 verses 9 to 10" → "Acts 4:9 to 10"; "chapter 4 verse 9" → "4:9". */
function collapseChapterVerseWords(text: string): string {
  return text
    .replace(/\bchapters?\s+(\d{1,3})\s*,?\s*(?:and\s+)?(?:verses?|vs?\.?)\s*(\d{1,3})/gi, "$1:$2")
    .replace(/\b(\d{1,3})\s*,?\s*(?:verses?|vs\.?)\s+(\d{1,3})/gi, "$1:$2")
    .replace(/\bchapters?\s+(\d{1,3})/gi, "$1");
}

export interface DetectedReference {
  raw: string;
  normalized: string;
  confidence: number;
}

type BookEntry = { name: string; chapters: Map<number, number> };

export class ReferenceDetectionService {
  constructor(private readonly bibleRepo: BibleRepository) {}

  detectInText(text: string, version?: BibleVersionCode): DetectedReference[] {
    const catalog = this.bibleRepo.chapterIndexFor(
      (version ?? config.defaultBibleVersion) as BibleVersionCode
    );
    if (!catalog.size) return [];

    const prepared = collapseChapterVerseWords(
      toLatinReferenceText(text)
        .replace(/\b([123])(?:st|nd|rd)\b/gi, "$1")
        .replace(/\b(first|second|third)\b/gi, (_, word: string) => {
          const n: Record<string, string> = { first: "1", second: "2", third: "3" };
          return n[word.toLowerCase()] ?? word;
        })
    );

    const found = new Map<string, DetectedReference>();
    const re =
      /\b((?:[1-3]\s+)?[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s*,?\s*(\d{1,3})(?:\s*[,:.]\s*(\d{1,3})|\s+(\d{1,3}))?(?:\s*(?:-|–|to|through|till|and)\s*(\d{1,3})\b)?/g;

    let match: RegExpExecArray | null;
    while ((match = re.exec(prepared)) !== null) {
      const raw = match[0];
      const book = this.resolveBook(match[1] ?? "", catalog);
      if (!book) continue;
      const chapter = Number(match[2]);
      const verse = match[3] != null ? Number(match[3]) : match[4] != null ? Number(match[4]) : undefined;
      const endVerse = match[5] != null ? Number(match[5]) : undefined;
      const normalized = this.toReference(book, chapter, verse, endVerse);
      if (!normalized || found.has(normalized)) continue;
      found.set(normalized, { raw: raw.trim(), normalized, confidence: 0.9 });
    }

    return [...found.values()];
  }

  private resolveBook(spoken: string, catalog: Map<string, BookEntry>): BookEntry | null {
    const spaced = spoken.toLowerCase().replace(/\s+/g, " ").trim();
    const compact = spaced.replace(/\s/g, "");
    const key = SPOKEN_BOOKS[compact] ?? SPOKEN_BOOKS[spaced] ?? spaced;
    // NKJV names the book "Psalm"; KJV and BSI use "Psalms".
    return catalog.get(key) ?? catalog.get(key.replace(/s$/, "")) ?? catalog.get(`${key}s`) ?? null;
  }

  private toReference(
    book: BookEntry,
    chapter: number,
    verse: number | undefined,
    endVerse?: number
  ): string | null {
    if (verse != null) {
      if (this.verseFits(book, chapter, verse)) {
        const range = endVerse != null && endVerse > verse && endVerse - verse <= 30 && this.verseFits(book, chapter, endVerse);
        return range ? `${book.name} ${chapter}:${verse}-${endVerse}` : `${book.name} ${chapter}:${verse}`;
      }
      // "Philippians 14.2" when the book has no chapter 14 → 4:2.
      if (chapter > this.maxChapter(book) && String(chapter).startsWith("1")) {
        const trimmed = Number(String(chapter).slice(1));
        if (this.verseFits(book, trimmed, verse)) return `${book.name} ${trimmed}:${verse}`;
      }
      return null;
    }

    // "Psalm 23" names a chapter. Other books need a verse, or a glued number like "Hebrews 38".
    if (chapter <= this.maxChapter(book)) {
      if (/^psalms?$/i.test(book.name) && this.verseFits(book, chapter, 1)) {
        return `${book.name} ${chapter}:1`;
      }
      return null;
    }
    const digits = String(chapter);
    for (let i = 1; i < digits.length; i++) {
      const ch = Number(digits.slice(0, i));
      const v = Number(digits.slice(i));
      if (v > 0 && this.verseFits(book, ch, v)) return `${book.name} ${ch}:${v}`;
    }
    return null;
  }

  private maxChapter(book: BookEntry): number {
    let max = 0;
    for (const chapter of book.chapters.keys()) max = Math.max(max, chapter);
    return max;
  }

  private verseFits(book: BookEntry, chapter: number, verse: number): boolean {
    const max = book.chapters.get(chapter);
    return max != null && verse >= 1 && verse <= max;
  }
}
