# Sermon Assistant

Offline-first desktop app for church media teams: live transcription, scripture detection, semantic “Find Scripture,” highlights, archive, and export (PDF / DOCX / Markdown).

**Not presentation software** — built for capture, lookup, and archiving.

## Stack

- **Shell:** Electron + React + TypeScript + Ant Design + Zustand  
- **API:** Express + Prisma + SQLite  
- **Scripture:** Local Bible SQLite files (`node:sqlite`) + FTS5 + optional `sentence-transformers` (Python)  
- **Transcription:** Faster-Whisper (Python, local mic)

## Quick start

```bash
cd selah
cp .env.example .env
npm install
npx prisma db push
```

### Sample KJV database (optional)

```bash
cd data/bibles
sqlite3 kjv.sqlite < sample-kjv.sqlite.sql
```

Add your full translation files as `data/bibles/niv.sqlite`, `nkjv.sqlite`, `ampc.sqlite`, etc.

### Python (Whisper + semantic search)

```bash
python -m venv python/.venv
python/.venv/Scripts/activate   # Windows
pip install -r python/requirements.txt
```

### Run (development)

Three processes: API, Vite, Electron.

```bash
npm run dev
```

Or run API + UI only in the browser:

```bash
npm run dev:server
npm run dev:vite
```

Open http://localhost:5173

## Modules

| Module | Route / area |
|--------|----------------|
| Sermon session | Dashboard → create; Live → Start/End |
| Live transcript | Live Sermon + `/api/transcription` |
| Reference detection | Auto on transcript save |
| Scripture lookup | Scripture Explorer |
| Find Scripture | Live Sermon (select text) |
| Highlights | Live Sermon toolbar |
| Archive | Archive filters |
| Export | Dashboard / Archive links → `/api/export/:id/:format` |

## API overview

- `GET/POST /api/sermons` — sessions  
- `POST /api/sermons/:id/start|end` — live lifecycle  
- `GET/POST /api/sermons/:id/transcript` — chunks (autosave every 5s from Whisper)  
- `GET /api/scripture/search|lookup` — FTS5 + reference parse  
- `POST /api/scripture/find` — exact + semantic match  
- `POST /api/transcription/start|stop` — Faster-Whisper  
- `GET /api/archive` — filter archive  
- `GET /api/export/:sermonId/{pdf|docx|markdown}`  

See `FOLDER_STRUCTURE.md` and `prisma/schema.prisma` for models.