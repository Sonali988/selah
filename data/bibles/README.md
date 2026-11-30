# Bible SQLite databases

Place one SQLite file per translation here. Expected naming:

- `kjv.sqlite` / `KJV.sqlite`
- `niv.sqlite`
- `nkjv.sqlite`
- `ampc.sqlite`

## Expected schema (per file)

The app supports two layouts:

### Layout A — `verses` + FTS5 virtual table `verses_fts`

```sql
CREATE TABLE verses (
  id INTEGER PRIMARY KEY,
  book TEXT NOT NULL,
  book_order INTEGER,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  text TEXT NOT NULL
);
CREATE VIRTUAL TABLE verses_fts USING fts5(
  text,
  book,
  content='verses',
  content_rowid='id'
);
```

### Layout B — flat `verse` table (common exports)

```sql
CREATE TABLE verse (
  book_id INTEGER,
  book TEXT,
  chapter INTEGER,
  verse INTEGER,
  text TEXT
);
```

FTS5 is created automatically on first open when missing (Layout B).

Reference lookup uses `Book Chapter:Verse` (e.g. `John 3:16`).