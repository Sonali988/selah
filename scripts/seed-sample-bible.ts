import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const dir = path.join(process.cwd(), "data", "bibles");
const dbPath = path.join(dir, "kjv.sqlite");

fs.mkdirSync(dir, { recursive: true });
if (fs.existsSync(dbPath)) {
  console.log("Sample kjv.sqlite already exists:", dbPath);
  process.exit(0);
}

const db = new DatabaseSync(dbPath);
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

const samples: [string, number, number, number, string][] = [
  [
    "John",
    43,
    3,
    16,
    "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
  ],
  [
    "Romans",
    45,
    8,
    28,
    "And we know that all things work together for good to them that love God, to them who are the called according to his purpose.",
  ],
  ["Psalm", 19, 23, 1, "The LORD is my shepherd; I shall not want."],
  [
    "Isaiah",
    23,
    41,
    10,
    "Fear thou not; for I am with thee: be not dismayed; for I am thy God: I will strengthen thee; yea, I will help thee; yea, I will uphold thee with the right hand of my righteousness.",
  ],
];

for (const row of samples) insert.run(...row);

db.exec(`
CREATE VIRTUAL TABLE verses_fts USING fts5(
  text, book, content='verses', content_rowid='id'
);
INSERT INTO verses_fts(verses_fts) VALUES('rebuild');
`);

console.log("Created", dbPath);