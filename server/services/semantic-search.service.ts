import fs from "fs";
import path from "path";
import { config } from "../config";
import { spawnPython } from "./python-runner";
import type { BibleVersionCode, ScriptureSearchMatch, VerseResult } from "../../shared/types";
import { BibleRepository } from "../repositories/bible.repository";

interface CachedEmbedding {
  reference: string;
  text: string;
  vector: number[];
}

interface EmbeddingsCacheFile {
  version: string;
  model: string;
  entries: CachedEmbedding[];
}

export class SemanticSearchService {
  private cache = new Map<string, CachedEmbedding[]>();

  constructor(private readonly bibleRepo: BibleRepository) {}

  async findMatches(
    query: string,
    version: BibleVersionCode = config.defaultBibleVersion as BibleVersionCode
  ): Promise<{ exact: ScriptureSearchMatch | null; similar: ScriptureSearchMatch | null }> {
    const trimmed = query.trim();
    if (!trimmed) return { exact: null, similar: null };

    const exactVerse = this.bibleRepo.searchExactPhrase(version, trimmed);
    const exact: ScriptureSearchMatch | null = exactVerse
      ? {
          reference: exactVerse.reference,
          version: exactVerse.version,
          text: exactVerse.text,
          confidence: 1,
          matchType: "exact",
        }
      : null;

    const ftsResults = this.bibleRepo.searchByText(version, trimmed, 10);
    const ftsMatches: ScriptureSearchMatch[] = ftsResults.map((v, i) => ({
      reference: v.reference,
      version: v.version,
      text: v.text,
      confidence: Math.max(0.5, 0.95 - i * 0.05),
      matchType: "fts",
    }));

    let semanticMatches: ScriptureSearchMatch[] = [];
    try {
      semanticMatches = await this.semanticSearch(trimmed, version);
    } catch {
      // Python / model unavailable — FTS-only fallback
    }

    const similar =
      semanticMatches.find((m) => m.reference !== exact?.reference) ??
      ftsMatches.find((m) => m.reference !== exact?.reference) ??
      semanticMatches[0] ??
      ftsMatches[0] ??
      null;

    if (similar && exact && similar.reference === exact.reference) {
      const alt = ftsMatches.find((m) => m.reference !== exact.reference) ?? semanticMatches[1] ?? null;
      return { exact, similar: alt };
    }

    return { exact, similar };
  }

  private async semanticSearch(query: string, version: BibleVersionCode): Promise<ScriptureSearchMatch[]> {
    const embeddings = await this.getEmbeddings(version);
    const queryVector = await this.embedText(query);
    if (!queryVector.length || !embeddings.length) return [];

    const scored = embeddings
      .map((e) => ({
        reference: e.reference,
        text: e.text,
        score: cosineSimilarity(queryVector, e.vector),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    return scored.map((s) => ({
      reference: s.reference,
      version,
      text: s.text,
      confidence: Math.min(0.99, Math.max(0, s.score)),
      matchType: "semantic" as const,
    }));
  }

  private async getEmbeddings(version: BibleVersionCode): Promise<CachedEmbedding[]> {
    const key = version.toUpperCase();
    const mem = this.cache.get(key);
    if (mem) return mem;

    if (fs.existsSync(config.embeddingsCacheFile)) {
      const raw = JSON.parse(fs.readFileSync(config.embeddingsCacheFile, "utf-8")) as EmbeddingsCacheFile;
      if (raw.version === key) {
        this.cache.set(key, raw.entries);
        return raw.entries;
      }
    }

    const verses = this.bibleRepo.getAllVersesForSemantic(version);
    if (!verses.length) return [];

    const vectors = await this.embedBatch(verses.map((v) => v.text));
    const entries: CachedEmbedding[] = verses.map((v, i) => ({
      reference: v.reference,
      text: v.text,
      vector: vectors[i] ?? [],
    }));

    this.cache.set(key, entries);
    const cachePayload: EmbeddingsCacheFile = {
      version: key,
      model: config.semanticModel,
      entries,
    };
    fs.mkdirSync(path.dirname(config.embeddingsCacheFile), { recursive: true });
    fs.writeFileSync(config.embeddingsCacheFile, JSON.stringify(cachePayload));

    return entries;
  }

  private embedText(text: string): Promise<number[]> {
    return this.runPython("semantic_embed.py", [text]).then((out) => {
      const parsed = JSON.parse(out) as { embeddings: number[][] };
      return parsed.embeddings[0] ?? [];
    });
  }

  private embedBatch(texts: string[]): Promise<number[][]> {
    return this.runPython("semantic_embed.py", texts).then((out) => {
      const parsed = JSON.parse(out) as { embeddings: number[][] };
      return parsed.embeddings;
    });
  }

  private runPython(script: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawnPython({
        scriptRelative: script,
        scriptArgs: ["--model", config.semanticModel, ...args],
      });

      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (d: Buffer) => {
        stdout += d.toString();
      });
      child.stderr?.on("data", (d: Buffer) => {
        stderr += d.toString();
      });
      child.on("close", (code) => {
        if (code !== 0) reject(new Error(stderr || `Python exited ${code}`));
        else resolve(stdout.trim());
      });
    });
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}