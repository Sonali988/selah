import type { BibleVersionCode, FindScriptureResponse, ScriptureSearchMatch } from "../../shared/types";
import { config } from "../config";
import { BibleRepository } from "../repositories/bible.repository";
import { SemanticSearchService } from "./semantic-search.service";

export class ScriptureSearchService {
  constructor(
    private readonly bibleRepo: BibleRepository,
    private readonly semantic: SemanticSearchService
  ) {}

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
}