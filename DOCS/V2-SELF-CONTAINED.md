# Fireside Archive v2.0 — Self-Contained Local Deployment

> **Status:** research / planning (not scheduled yet). Captures the analysis of turning the
> cloud-backed v1 into a single self-contained Docker deployment: its own Next.js app, a local
> lite LLM (Qwen via Ollama), Qdrant (open-source vector DB), and a local NoSQL database + auth,
> all running on a user's machine.
>
> **Guiding principle:** still *"support teaching and consultation, not replace them"* — everything
> must be offline-capable, mirrorable, and AI-augmented (not dependent).

---

## 1. Goal

A user can pull one image (or run one `docker compose up`) and get a fully local stack:

| Service | Role |
|---|---|
| **app** | Next.js 16 (App Router, Node runtime) — UI + `/api/ai`, `/api/qdrant` |
| **ollama** | Local LLM (e.g. Qwen 7B q4) + local embeddings (nomic-embed-text) |
| **qdrant** | Open-source vector DB for RAG retrieval |
| **db/auth** | Local NoSQL datastore + auth (Firebase Emulator Suite, or PocketBase/CouchDB) |

No cloud keys required; optionally online (OpenRouter/DeepSeek) when configured.

---

## 2. Current-state assessment (v1 as built)

### Already container-friendly

- **Qdrant + Ollama are Docker-native** and are the exact open-source stack the RAG layer uses.
- **AI calls are already server-side** behind Route Handlers:
  - `/api/ai` → `src/lib/aiProviders.ts` (OpenRouter chat, Ollama embeddings, Ollama chat fallback).
  - `/api/qdrant` → `src/lib/qdrantClient.ts` (health/ensure/recreate/upsert/delete/search/count).
  - The browser never talks to Ollama/Qdrant directly — only the Next server does (no CORS, clean
    internal networking, only port 3000 needs exposing).
- **Strict layering**: all Firestore access lives in `src/repositories/**` (all extend
  `BaseRepository`), entity construction in `src/factories/**`, types in `src/types/index.ts`.
- **Auth surface is small**: `src/services/authService.ts` + `src/context/AuthContext.tsx`
  + one direct `getDoc` read in `AuthContext`.
- **Node runtime works in a container**: in Docker we drop the manual static-export step and run
  `next start` / `output: 'standalone'`; `/api/*` Route Handlers work normally.
- **Integration pipeline scratch** (raw PDFs, parsed snippets, cursor) lives in the user's
  browser (IndexedDB) — unchanged by containerising; only final atoms go to the DB.
- **RAG reindex** (`embeddingService.reindexAll`) already **recreates** the Qdrant collection, so
  changing embedding model/dimension is simply a re-run.

### Coupled to the cloud (needs work for v2)

| Area | Today | Impact |
|---|---|---|
| **Database** | Firebase Firestore via client SDK, `NEXT_PUBLIC_FIREBASE_*` | Requires Google cloud project |
| **Auth** | Firebase Auth; email/password **and** Google SSO popup | Google SSO won't work offline |
| **Emulator hook** | `src/lib/firebase.ts` has **no** `connectFirestoreEmulator` / `connectAuthEmulator` | Emulator path not wired yet |
| **Config baking** | `NEXT_PUBLIC_*` read in `firebase.ts`, `aiSettings.ts`, `referenceService.ts`, `pdfParserService.ts`, `firesideIntegrationService.ts` | Values are inlined at build time → one image is host-specific |
| **Chat default** | OpenRouter `deepseek/deepseek-v4.1-flash` | Cloud; needs local default (Ollama/Qwen) for v2 |
| **Other AI paths** | `firesideIntegrationService` (DeepSeek Reasoner + Gemini), `pdfParserService` (DeepSeek + Ollama), `referenceService` (DeepSeek → Ollama → mock) read `NEXT_PUBLIC_*` keys | Cloud keys assumed; should degrade to local Ollama or disable |
| **Client-sent endpoints** | `aiSettings` (localStorage) sends `embedBaseUrl` / `qdrantUrl` to the Route Handlers | In Docker the server should enforce env hosts (ignore client hosts) |
| **Static export** | Manual `output: 'export'` for Firebase Hosting | Not needed for Docker; keep optional for content-only mirror |
| **Admin bootstrap** | Roles promoted by editing `user/{uid}` in the Firebase console | Needs seeding / first-run admin in v2 |

---

## 3. Persistence & auth options

### Option A — Bundle the Firebase Emulator Suite (fastest, zero data-layer rewrite)
- Container runs `firebase emulators:start --only firestore,auth` with
  `--import` / `--export-on-exit` on a volume.
- Small code change: add `connectFirestoreEmulator` / `connectAuthEmulator` in `firebase.ts`
  behind an env flag; disable the Google SSO button (emulator supports email/password).
- **Pros:** same SDK, same `firestore.rules`, works today.
- **Cons:** emulators are a dev/test tool — file-based persistence, weaker multi-user/ops story.
  Good to *prove* the image, not ideal as the permanent datastore.

### Option B — Self-hostable datastore + auth (recommended for the real v2)

| Candidate | Type | Auth | Fit |
|---|---|---|---|
| **PocketBase** | SQLite, REST/SSE | built-in users + rules | Best effort/ratio; single binary; MIT |
| **CouchDB** | document NoSQL | basic auth / proxy | Great replication & mirroring |
| **SurrealDB** | multi-model | built-in | Modern, smaller ecosystem |
| **MongoDB** | document NoSQL | none built-in | Needs separate auth layer |

**Lift for Option B** is contained to:
- `BaseRepository` (Firestore primitives: `collection/doc/getDocs/addDoc/updateDoc/deleteDoc/query/where/orderBy/serverTimestamp`),
- the domain repositories (`Snippet`, `Deepening`, `Fireside`, `FiresideFamily`, `Tag`, `Reference`, `Outline`, `Media`, `IntegrationJob`),
- `authService.ts` + `AuthContext.tsx`,
- seeding (`src/lib/seed.ts`) and the role checks (`firestore.rules` → app/auth-layer guards).
- Factories, types, services, pages, and the RAG stack are unaffected.

**Recommendation:** validate packaging with **Option A**, then ship the real v2 on **PocketBase**
(one file, copy/backup-able SQLite, enough for a teaching archive).

---

## 4. Recommended v2 architecture

```
┌──────────────────────── docker compose (single host) ─────────────────────────┐
│  app      Next.js standalone  :3000  (only exposed port)                       │
│   ├── /api/ai      → ollama:11434                                              │
│   ├── /api/qdrant  → qdrant:6333                                               │
│   └── reads/writes → db:8090 (PocketBase)  or  firestore-emulator:8080          │
│  qdrant   qdrant/qdrant        volume qdrant_storage                           │
│  ollama   ollama/ollama        volume ollama_models   (init: pull models)      │
│  db/auth  pocketbase (or emulator)  volume data                                │
└───────────────────────────────────────────────────────────────────────────────┘
```

- Internal service DNS only (`ollama:11434`, `qdrant:6333`); browser ↔ app only.
- Healthchecks + `depends_on` (condition: service_healthy); optional Caddy/traefik for LAN TLS.
- Volumes for Qdrant storage, Ollama models, DB data.

---

## 5. LLM & embeddings

- **Chat:** Ollama in compose + **Qwen**. Suggested: `qwen2.5:7b-instruct-q4_K_M` (~4.7 GB) or
  `qwen3:8b`; CPU-light fallback `qwen2.5:3b-q4`. Swap `chatProvider` default to `ollama`
  (route handler already falls back to Ollama; `aiSettings` currently defaults to OpenRouter).
- **Alternatives:** `llama.cpp` server (light GGUF) or **vLLM** (GPU, OpenAI-compatible, faster);
  Ollama is the least-friction because `/api/ai` already speaks Ollama's `/api/chat` + `/api/embed`.
- **Embeddings:** keep `nomic-embed-text` (768-dim, already wired) or move to `bge-m3` /
  `qwen3-embedding`. Changing model/dimension requires a reindex — `reindexAll` recreates the
  Qdrant collection, so it's a single click.
- **Model packaging:** don't bake weights into the image layer; use a models volume and a
  first-run `ollama pull` init step (or a pre-seeded volume).
- **Online optional:** keep `OPENROUTER_API_KEY` / DeepSeek / Gemini as optional overrides but
  make local Ollama/Qwen the default and remove hard dependencies on cloud keys in
  `referenceService`, `pdfParserService`, `firesideIntegrationService`.

---

## 6. Runtime configuration (portable image problem)

`NEXT_PUBLIC_*` values are **inlined at `next build`** → a single image cannot be reconfigured by
env at run time. For v2:

1. Add `GET /api/config` that returns non-secret runtime config from server env
   (Firebase/emulator endpoints, default models, feature flags); client reads it at boot.
2. In self-contained mode, `/api/ai` and `/api/qdrant` should **enforce server env hosts**
   (`OLLAMA_BASE_URL`, `QDRANT_URL`) and ignore client-supplied hosts; the settings page then
   only edits model/quality choices (topK, threshold, temperature).
3. Move non-public secrets/config (`OPENROUTER_API_KEY`, DB credentials) server-side only.
4. Keep `NEXT_PUBLIC_*` only for truly build-time/public values, or drop them in favour of
   `/api/config`.

---

## 7. Packaging notes

- `next.config.ts`: add `output: 'standalone'` for the Docker build; runner stage runs
  `node server.js`. (Keep static export as an optional mode for content-only mirroring.)
- Multi-stage Dockerfile: `deps → build → runner` (Node 20 LTS, slim/alpine; note native modules).
- The existing `scripts/fix-lightningcss.cjs` postinstall guard is harmless in a Linux image
  and helps if Turbopack is used.
- Native deps: `@next/swc-linux-x64-gnu`, `lightningcss-linux-x64-gnu`. Build on Linux (CI) so
  the correct binaries are installed.
- Seed/first-run: create a default SuperAdmin (env `ADMIN_EMAIL`/`ADMIN_PASSWORD` or a wizard),
  optionally disable open signup; no cloud console to promote roles.
- Disable/hide Google SSO when offline (emulator or PocketBase don't provide it).
- `IndexedDB` PDF-import workspace is per-browser — fine for a single-operator local setup;
  server-side originals (if ever needed) would be a separate change.

---

## 8. Data, backup & mirroring

- Volumes: `qdrant_storage` (snapshots API), `ollama_models`, DB data file/dir.
- Content is Markdown-first → export JSON/Markdown snapshots as in v1 mirroring goals.
- Qdrant collection can be rebuilt from DB content via `reindexAll` (small archive ⇒ cheap).
- Keep backups simple: copy DB file + Qdrant snapshot; optional scheduled backup job.

---

## 9. Resource sizing (rough)

| Tier | Hardware | Notes |
|---|---|---|
| Minimal | 8 GB RAM, CPU only | Qwen 3B q4; slower answers; fine for 1–2 users |
| Recommended | 16 GB RAM, CPU or modest GPU | Qwen 7B q4; interactive |
| GPU | NVIDIA + container toolkit | 7B/14B fast; vLLM optional |

Disk: ~5–10 GB for model(s) + embeddings + Qdrant + DB.

---

## 10. Risks / gotchas

- **Emulator ≠ production DB** (persistence, auth hardening, ops) — use only to validate packaging.
- **Build-time env baking** is the biggest portability trap; solve with `/api/config` before shipping.
- **Cloud key assumptions** are scattered across services (`NEXT_PUBLIC_DEEPSEEK_*`,
  `NEXT_PUBLIC_GEMINI_*`, OpenRouter) — audit and make every AI path degrade to local Ollama.
- **SSO offline** breaks the login page unless hidden/disabled.
- **Migration**: existing Firestore content must be exported and imported into the new store
  (write a one-off script; verify with `tsc` + a few queries).
- **drvfs/WSL quirks** (`next-server` handles, lightningcss fallback) are WSL/Windows artifacts —
  a clean Linux container avoids them, but the postinstall guard is a free safety net.
- **Auth/rules**: `firestore.rules` (roles via `user/{uid}.role`) must be re-implemented in the
  new datastore's rules or app guards.

---

## 11. Phased plan for v2

1. **Packaging spike (Option A):** `output: 'standalone'` + Dockerfile + compose
   (app, qdrant, ollama, firebase emulators) + emulator hook in `firebase.ts`.
   *Accept:* `docker compose up` → app loads, login (email/password), upload guide+PDFs,
   approve a fireside, reindex, semantic search, grounded answer with Qwen.
2. **Runtime config:** `/api/config`, server-enforced Ollama/Qdrant hosts, Ollama/Qwen default,
   hide Google SSO, audit cloud-key paths.
   *Accept:* one image runs with a different `.env` without rebuild; no cloud keys present.
3. **Datastore migration (Option B, PocketBase):** swap `BaseRepository` + auth + seeding;
   export/import existing Firestore data; re-implement role checks.
   *Accept:* full CRUD + auth + roles + pipeline + RAG work with zero Firebase dependency.
4. **Model bootstrap & ops:** compose init pulls Qwen + nomic-embed-text; healthchecks; backups;
   docs (RAM/GPU); optional LAN TLS.
   *Accept:* fresh host → `docker compose up` → usable in ≤ N minutes, offline.

---

## 12. Open decisions (checklist)

- [ ] Option A (emulator) vs Option B (PocketBase/CouchDB) for the shipped v2 — *recommend B, A as spike*
- [ ] Chat model + quant: `qwen2.5:7b-instruct-q4_K_M` / `qwen3:8b` / `qwen2.5:3b` fallback
- [ ] Embedding model: keep `nomic-embed-text` (768) or move to `bge-m3` / `qwen3-embedding`
- [ ] Runtime-config approach: `/api/config` vs server-only endpoints
- [ ] Auth: open signup vs admin-created accounts; first-run SuperAdmin mechanism
- [ ] Keep Firebase Hosting static export as an optional content-only mirror?
- [ ] Backup strategy (DB file + Qdrant snapshots) and restore procedure
- [ ] Licensing/attribution bundle for Qwen / Qdrant / Ollama / Next.js / PocketBase

