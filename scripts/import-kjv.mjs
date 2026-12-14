/**
 * Download the public-domain KJV (thiagobodruk/bible) and build data/bibles/kjv.sqlite.
 * Run: npm run import:kjv
 */
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "data", "bibles");
const outFile = path.join(outDir, "kjv.sqlite");
const jsonUrl = "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json";

fs.mkdirSync(outDir, { recursive: true });

console.log("Downloading KJV JSON…");
const res = await fetch(jsonUrl);
if (!res.ok) {
  throw new Error(`Download failed: ${res.status} ${res.statusText}`);
}
const books = await res.json();
if (!Array.isArray(books) || books.length < 66) {
  throw new Error("Unexpected KJV JSON shape");
}

if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
const db = new DatabaseSync(outFile);
db.exec(`
  CREATE TABLE verses (
    id INTEGER PRIMARY KEY,
    book TEXT NOT NULL,
    book_order INTEGER,
    chapter INTEGER NOT NULL,
    verse INTEGER NOT NULL,
    text TEXT NOT NULL
  );
`);

const insert = db.prepare(
  `INSERT INTO verses (book, book_order, chapter, verse, text) VALUES (?, ?, ?, ?, ?)`
);

let count = 0;
db.exec("BEGIN");
books.forEach((book, bookOrder) => {
  const name = String(book.name ?? book.book ?? "").trim();
  const chapters = book.chapters ?? [];
  chapters.forEach((verses, chapterIndex) => {
    verses.forEach((text, verseIndex) => {
      insert.run(name, bookOrder + 1, chapterIndex + 1, verseIndex + 1, String(text));
      count += 1;
    });
  });
});
db.exec("COMMIT");

db.exec(`
  CREATE VIRTUAL TABLE verses_fts USING fts5(
    text,
    book,
    content='verses',
    content_rowid='id'
  );
  INSERT INTO verses_fts(rowid, text, book) SELECT id, text, book FROM verses;
`);
db.close();

console.log(`Wrote ${count} verses to ${outFile}`);
