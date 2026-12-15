import type {
  BibleVersionCode,
  FindScriptureResponse,
  ScriptureSearchMatch,
  ScriptureSuggestResponse,
} from "../../shared/types";
import { config } from "../config";
import { BibleRepository } from "../repositories/bible.repository";
import { SemanticSearchService } from "./semantic-search.service";
import type { ReferenceDetectionService } from "./reference-detection.service";
import { buildSuggestions, verseKey, VerseIndex } from "./scripture-suggest";

export class ScriptureSearchService {
  private indexes = new Map<string, VerseIndex | null>();

  constructor(
    private readonly bibleRepo: BibleRepository,
    private readonly semantic: SemanticSearchService,
    private readonly detection: ReferenceDetectionService
  ) {}

  /** Built once per translation (~31k verses); null when that Bible file is missing. */
  indexFor(version: BibleVersionCode): VerseIndex | null {
    const key = version.toUpperCase();
    if (this.indexes.has(key)) return this.indexes.get(key)!;
    const verses = this.bibleRepo.getDb(key) ? this.bibleRepo.getAllVersesForSemantic(key) : [];
    const index = verses.length ? new VerseIndex(verses) : null;
    this.indexes.set(key, index);
    return index;
  }

  warmIndexes(): void {
    this.indexFor(config.defaultBibleVersion);
    this.indexFor(config.hindiBibleVersion);
  }

  lookupReference(reference: string, version?: BibleVersionCode) {
    const v = (version ?? config.defaultBibleVersion) as BibleVersionCode;
    const parsed = this.bibleRepo.parseReference(reference);
    if (parsed) {
      return this.bibleRepo.lookupByReference(v, reference);
    }
    return [];
  }

  searchText(query: string, version?: BibleVersionCode, limit = 25): ScriptureSearchMatch[] {
    const v = (version ?? config.defaultBibleVersion) as BibleVersionCode;
    const byRef = this.bibleRepo.lookupByReference(v, query);
    if (byRef.length) {
      return byRef.map((verse) => ({
        reference: verse.reference,
        version: verse.version,
        text: verse.text,
        confidence: 1,
        matchType: "reference" as const,
      }));
    }

    return this.bibleRepo.searchByText(v, query, limit).map((verse, i) => ({
      reference: verse.reference,
      version: verse.version,
      text: verse.text,
      confidence: Math.max(0.4, 0.9 - i * 0.03),
      matchType: "fts" as const,
    }));
  }

  async findScriptureFromTranscript(
    selectedText: string,
    version?: BibleVersionCode
  ): Promise<FindScriptureResponse> {
    const v = (version ?? config.defaultBibleVersion) as BibleVersionCode;
    const { exact, similar } = await this.semantic.findMatches(selectedText, v);
    const candidates = this.searchText(selectedText, v, 10);

    return {
      exactMatch: exact,
      similarMatch: similar,
      candidates,
    };
  }

  listVersions(): BibleVersionCode[] {
    return this.bibleRepo.listVersions();
  }

  suggestFromTranscript(
    text: string,
    options: { version?: BibleVersionCode; hindiVersion?: BibleVersionCode; mode?: "live" | "find" } = {}
  ): ScriptureSuggestResponse {
    const englishVersion = (options.version ?? config.defaultBibleVersion) as BibleVersionCode;
    const hindiVersion = (options.hindiVersion ?? config.hindiBibleVersion) as BibleVersionCode;
    const english = this.indexFor(englishVersion);
    const hindi = this.indexFor(hindiVersion);
    if (!english && !hindi) {
      return { bibleAvailable: false, suggestions: [] };
    }

    const mode = options.mode ?? "live";
    const suggestions = buildSuggestions(text, { english, hindi }, { mode });

    const spoken = this.detection
      .detectInText(text, englishVersion)
      .map((ref) => this.matchForReference(ref.normalized, englishVersion, hindiVersion, 1, "reference"))
      .filter((m): m is ScriptureSearchMatch => m !== null);
    if (!spoken.length) return { bibleAvailable: true, suggestions };

    const covered = (m: ScriptureSearchMatch) => spoken.some((r) => sameStart(r.reference, m.reference));
    if (mode === "find") {
      const rest = suggestions.flatMap((s) => s.matches).filter((m) => m.confidence >= 0.5 && !covered(m));
      return { bibleAvailable: true, suggestions: [{ clause: text.trim(), matches: [...spoken, ...rest] }] };
    }
    const rest = suggestions
      .map((s) => ({ ...s, matches: s.matches.filter((m) => !covered(m)) }))
      .filter((s) => s.matches.length);
    return { bibleAvailable: true, suggestions: [{ clause: text.trim(), matches: spoken }, ...rest] };
  }

  /**
   * Verse text (joined for ranges like "Acts 4:9-10") in the English Bible, with the
   * Hindi Bible text attached. Null when the reference does not exist in that Bible.
   */
  matchForReference(
    reference: string,
    englishVersion: BibleVersionCode,
    hindiVersion: BibleVersionCode,
    confidence: number,
    matchType: ScriptureSearchMatch["matchType"]
  ): ScriptureSearchMatch | null {
    const verses = this.bibleRepo.lookupByReference(englishVersion, reference);
    if (!verses.length) return null;
    const first = verses[0]!;
    const last = verses[verses.length - 1]!;
    const label =
      verses.length > 1 ? `${first.book} ${first.chapter}:${first.verse}-${last.verse}` : first.reference;
    const hindi = this.indexFor(hindiVersion);
    const hindiText = hindi
      ? verses
          .map((v) => hindi.get(verseKey(v))?.text)
          .filter(Boolean)
          .join(" ")
      : "";
    return {
      reference: label,
      version: first.version,
      text: verses.map((v) => v.text).join(" "),
      confidence,
      matchType,
      secondary: hindiText ? { version: hindiVersion.toUpperCase(), text: hindiText } : undefined,
    };
  }
}

/** "Acts 4:9-10" and "Acts 4:9" point at the same spot in a sermon. */
export function sameStart(a: string, b: string): boolean {
  return a.split("-")[0] === b.split("-")[0];
}