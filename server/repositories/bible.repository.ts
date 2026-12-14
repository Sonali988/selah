import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config";
import type { BibleVersionCode, VerseResult } from "../../shared/types";

const BOOK_ALIASES: Record<string, string> = {
  ps: "Psalm",
  psa: "Psalm",
  psalm: "Psalm",
  psalms: "Psalm",
  jn: "John",
  jo: "John",
  rom: "Romans",
  roms: "Romans",
  isa: "Isaiah",
  mt: "Matthew",
  matt: "Matthew",
  "1co": "1 Corinthians",
  "2co": "2 Corinthians",
};

const SKIP_FILES = new Set(["alternative_book_names.sqlite"]);

export interface ParsedReference {
  book: string;
  chapter: number;
  verseStart: number;
  verseEnd?: number;
}

type VerseRow = { book: string; bookNumber?: number | null; chapter: number; verse: number; text: string };

type SchemaKind = "flat_verses" | "book_verse";

export class BibleRepository {
  private connections = new Map<string, DatabaseSync>();
  private schemaCache = new Map<string, SchemaKind>();

  listVersions(): BibleVersionCode[] {
    if (!fs.existsSync(config.bibleDataDir)) return [];
    return fs
      .readdirSync(config.bibleDataDir)
      .filter((f) => (f.endsWith(".sqlite") || f.endsWith(".db")) && !SKIP_FILES.has(f.toLowerCase()))
      .map((f) => path.basename(f, path.extname(f)).toUpperCase())
      .filter((v) => {
        const db = this.getDb(v as BibleVersionCode);
        return db !== null;
      });
  }

  resolveDbPath(version: BibleVersionCode): string | null {
    const candidates = [
      path.join(config.bibleDataDir, `${version.toLowerCase()}.sqlite`),
      path.join(config.bibleDataDir, `${version}.sqlite`),
      path.join(config.bibleDataDir, `${version.toLowerCase()}.db`),
    ];

    if (!fs.existsSync(config.bibleDataDir)) return null;
    const files = fs.readdirSync(config.bibleDataDir);
    const versionLower = version.toLowerCase();
    for (const f of files) {
      if (!f.endsWith(".sqlite") && !f.endsWith(".db")) continue;
      const base = path.basename(f, path.extname(f)).toLowerCase();
      if (base === versionLower || base.startsWith(`${versionLower} `)) {
        candidates.unshift(path.join(config.bibleDataDir, f));
      }
    }

    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  getDb(version: BibleVersionCode): DatabaseSync | null {
    const key = version.toUpperCase();
    const existing = this.connections.get(key);
    if (existing) return existing;

    const dbPath = this.resolveDbPath(key);
    if (!dbPath) return null;

    try {
      const db = new DatabaseSync(dbPath, { readOnly: true });
      this.detectSchema(db, key);
      this.connections.set(key, db);
      return db;
    } catch {
      return null;
    }
  }

  private detectSchema(db: DatabaseSync, versionKey: string): SchemaKind {
    const cached = this.schemaCache.get(versionKey);
    if (cached) return cached;

    const versesTable = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='verses'`)
      .get() as { name: string } | undefined;

    let kind: SchemaKind;
    if (versesTable) {
      kind = "flat_verses";
    } else {
      const verseTable = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='verse'`)
        .get();
      if (!verseTable) {
        throw new Error("Unsupported bible schema");
      }
      kind = "book_verse";
    }
    this.schemaCache.set(versionKey, kind);
    return kind;
  }

  private schema(db: DatabaseSync, version: BibleVersionCode): SchemaKind {
    return this.detectSchema(db, version.toUpperCase());
  }

  private chapterIndex = new Map<string, Map<string, { name: string; chapters: Map<number, number> }>>();

  /** book name (lowercase) → max verse for each chapter. Empty when that Bible file is missing. */
  chapterIndexFor(version: BibleVersionCode): Map<string, { name: string; chapters: Map<number, number> }> {
    const key = version.toUpperCase();
    const cached = this.chapterIndex.get(key);
    if (cached) return cached;

    const empty = new Map<string, { name: string; chapters: Map<number, number> }>();
    const db = this.getDb(version);
    if (!db) {
      this.chapterIndex.set(key, empty);
      return empty;
    }

    const rows =
      this.schema(db, version) === "flat_verses"
        ? (db.prepare(`SELECT book, chapter, MAX(verse) AS maxVerse FROM verses GROUP BY book, chapter`).all() as {
            book: string;
            chapter: number;
            maxVerse: number;
          }[])
        : (db
            .prepare(
              `SELECT b.name AS book, v.chapter AS chapter, MAX(v.verse) AS maxVerse
               FROM verse v INNER JOIN book b ON b.id = v.book_id
               GROUP BY b.name, v.chapter`
            )
            .all() as { book: string; chapter: number; maxVerse: number }[]);

    for (const row of rows) {
      const bookKey = row.book.toLowerCase();
      let entry = empty.get(bookKey);
      if (!entry) {
        entry = { name: row.book, chapters: new Map() };
        empty.set(bookKey, entry);
      }
      entry.chapters.set(Number(row.chapter), Number(row.maxVerse));
    }
    this.chapterIndex.set(key, empty);
    return empty;
  }

  parseReference(input: string): ParsedReference | null {
    const cleaned = input.trim().replace(/\s+/g, " ");
    const match =
      /^(\d?\s?[1-3]?\s?[A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(\d+)(?::(\d+)(?:\s*[-–]\s*(\d+))?)?$/i.exec(cleaned);
    if (!match) return null;

    let book = match[1]?.trim() ?? "";
    const aliasKey = book.toLowerCase().replace(/\s/g, "");
    if (BOOK_ALIASES[aliasKey]) book = BOOK_ALIASES[aliasKey]!;

    const chapter = Number(match[2]);
    const verseStart = match[3] ? Number(match[3]) : 1;
    const verseEnd = match[4] ? Number(match[4]) : undefined;

    return { book, chapter, verseStart, verseEnd };
  }

  lookupByReference(version: BibleVersionCode, reference: string): VerseResult[] {
    const parsed = this.parseReference(reference);
    if (!parsed) return [];

    const db = this.getDb(version);
    if (!db) return [];

    const endVerse = parsed.verseEnd ?? parsed.verseStart;
    const flat = this.schema(db, version) === "flat_verses";
    const bookCol = flat ? "book" : "b.name";
    const chapterCol = flat ? "chapter" : "v.chapter";
    const verseCol = flat ? "verse" : "v.verse";

    // Exact name first so "John" does not also pull in 1–3 John.
    for (const [op, pattern] of [
      ["=", parsed.book],
      ["LIKE", `${parsed.book}%`],
      ["LIKE", `%${parsed.book}%`],
    ] as const) {
      const rows = this.queryVerses(db, version, {
        whereSql: `lower(${bookCol}) ${op} lower(?) AND ${chapterCol} = ? AND ${verseCol} BETWEEN ? AND ?`,
        params: [pattern, parsed.chapter, parsed.verseStart, endVerse],
        orderBy: flat ? "verse" : undefined,
      });
      if (!rows.length) continue;
      const firstBook = rows[0]!.book;
      return this.mapRows(
        version,
        rows.filter((r) => r.book === firstBook)
      );
    }
    return [];
  }

  searchByText(version: BibleVersionCode, query: string, limit = 20): VerseResult[] {
    const db = this.getDb(version);
    if (!db) return [];

    const fts = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='verses_fts'`)
      .get() as { name: string } | undefined;

    if (fts && this.schema(db, version) === "flat_verses") {
      try {
        const rows = db
          .prepare(
            `SELECT v.book, v.chapter, v.verse, v.text,
                    bm25(verses_fts) AS rank
             FROM verses_fts f
             JOIN verses v ON v.id = f.rowid
             WHERE verses_fts MATCH ?
             ORDER BY rank
             LIMIT ?`
          )
          .all(this.toFtsQuery(query), limit) as VerseRow[];
        if (rows.length) return this.mapRows(version, rows);
      } catch {
        // fall through to LIKE
      }
    }

    const like = `%${query.replace(/%/g, "")}%`;
    return this.mapRows(
      version,
      this.queryVerses(db, version, {
        whereSql:
          this.schema(db, version) === "flat_verses" ? `text LIKE ?` : `v.text LIKE ?`,
        params: [like],
        limit,
      })
    );
  }

  searchExactPhrase(version: BibleVersionCode, phrase: string): VerseResult | null {
    const normalized = phrase.trim().toLowerCase();
    const db = this.getDb(version);
    if (!db) return null;

    const rows = this.mapRows(
      version,
      this.queryVerses(db, version, {
        whereSql:
          this.schema(db, version) === "flat_verses"
            ? `lower(text) = ? OR lower(text) LIKE ?`
            : `lower(v.text) = ? OR lower(v.text) LIKE ?`,
        params: [normalized, `%${normalized}%`],
        limit: 1,
      })
    );

    return rows[0] ?? null;
  }

  getAllVersesForSemantic(version: BibleVersionCode): VerseResult[] {
    const db = this.getDb(version);
    if (!db) return [];
    return this.mapRows(version, this.queryVerses(db, version, {}));
  }

  private queryVerses(
    db: DatabaseSync,
    version: BibleVersionCode,
    opts: {
      whereSql?: string;
      params?: (string | number)[];
      orderBy?: string;
      limit?: number;
    }
  ): VerseRow[] {
    const kind = this.schema(db, version);

    if (kind === "flat_verses") {
      let sql = `SELECT book, book_order AS bookNumber, chapter, verse, text FROM verses`;
      const params = [...(opts.params ?? [])];
      if (opts.whereSql) {
        sql += ` WHERE ${opts.whereSql}`;
      }
      if (opts.orderBy) sql += ` ORDER BY ${opts.orderBy}`;
      if (opts.limit) sql += ` LIMIT ?`;
      if (opts.limit) params.push(opts.limit);
      return db.prepare(sql).all(...params) as VerseRow[];
    }

    let sql = `SELECT b.name AS book, b.book_reference_id AS bookNumber, v.chapter AS chapter, v.verse AS verse,
                      v.text AS text
               FROM verse v
               INNER JOIN book b ON b.id = v.book_id`;
    const params = [...(opts.params ?? [])];
    if (opts.whereSql) {
      sql += ` WHERE ${opts.whereSql}`;
    }
    sql += ` ORDER BY b.id, v.chapter, v.verse`;
    if (opts.limit) {
      sql += ` LIMIT ?`;
      params.push(opts.limit);
    }
    return db.prepare(sql).all(...params) as VerseRow[];
  }

  private mapRows(version: BibleVersionCode, rows: VerseRow[]): VerseResult[] {
    return rows.map((r) => ({
      reference: `${r.book} ${r.chapter}:${r.verse}`,
      version,
      text: String(r.text ?? "").replace(/\s+/g, " ").trim(),
      book: r.book,
      bookNumber: r.bookNumber ?? undefined,
      chapter: r.chapter,
      verse: r.verse,
    }));
  }

  private toFtsQuery(query: string): string {
    return query
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => `"${w.replace(/"/g, "")}"`)
      .join(" ");
  }
}