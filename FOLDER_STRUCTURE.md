# Sermon Assistant — folder structure

```
sermon-assistant/
├── electron/                 # Electron main + preload
│   ├── main.ts
│   └── preload.ts
├── prisma/
│   └── schema.prisma         # App SQLite (sessions, transcript, highlights)
├── data/
│   ├── app.db                # Created by Prisma migrate (gitignored)
│   └── bibles/               # Your KJV, NIV, NKJV, AMPC SQLite files
├── python/
│   ├── requirements.txt
│   ├── whisper_stream.py     # Faster-Whisper mic streaming
│   └── semantic_embed.py     # sentence-transformers embeddings
├── server/                   # Express API (repository + service layers)
│   ├── index.ts
│   ├── app.ts
│   ├── config.ts
│   ├── container.ts
│   ├── db/
│   ├── repositories/
│   │   ├── sermon.repository.ts
│   │   ├── transcript.repository.ts
│   │   ├── scripture-reference.repository.ts
│   │   ├── highlight.repository.ts
│   │   └── bible.repository.ts
│   ├── services/
│   │   ├── sermon-session.service.ts
│   │   ├── reference-detection.service.ts
│   │   ├── scripture-search.service.ts
│   │   ├── semantic-search.service.ts
│   │   ├── whisper.service.ts
│   │   └── export.service.ts
│   └── routes/
├── shared/types/             # DTOs shared by API + React
├── src/                      # React + Ant Design + Zustand
│   ├── api/client.ts
│   ├── stores/
│   ├── pages/
│   └── components/
├── package.json
└── vite.config.ts
```

## Architecture patterns

| Layer | Responsibility |
|--------|----------------|
| **Repository** | Prisma / `better-sqlite3` data access |
| **Service** | Business rules (autosave, detection, search, export) |
| **Routes** | HTTP mapping only |
| **Zustand** | UI state + API orchestration |