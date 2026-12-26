# Firebase / Firestore Rules of Engagement

## Collections (exact names — rules match on these)

`user`, `firesideFamily`, `fireside`, `snippet`, `deepening`, `supportingMaterial`, `comment`,
`tag`, `outline`, `media`, `references`, `integrationJobs` (+ `auditLog`, reserved for future).

Two names are easy to get wrong: **`references`** (plural) and **`integrationJobs`** (camelCase).

## Hard requirements

1. **Every new collection needs a `match` block in `firestore.rules`.** A missing block surfaces in
   the UI as `Missing or insufficient permissions` — check rules before debugging app code.
2. **Every `where` + `orderBy` query needs a composite index** in `firestore.indexes.json`
   (e.g. `integrationJobs` on `status ASC, createdAt DESC`). Otherwise Firestore returns a
   `failed-precondition` error containing a console link that creates the index.
3. **Respect read rules in queries.** `outline` is not world-readable:
   query `where('isPublic','==',true)` or `where('userId','==',uid)` instead of `findAll()`.
4. Roles come from the `user/{uid}` document; rules use `get(...).data.role in ['Admin','SuperAdmin']`.

Current policy summary: public read + admin write for content collections; `outline` is
owner-or-public; `comment` is public read, authenticated create; `integrationJobs` is admin-only.

## Auth flow

1. `authService` performs sign-in / sign-up (email/password and Google SSO).
2. New users get a `user` document with `role: 'Participant'`.
3. `AuthContext` listens to `onAuthStateChanged` and loads the profile via `getDoc(doc(db,'user',uid))`.
4. Components read `const { user, profile, loading } = useAuth()`.
5. Promote roles by editing the `user` document directly (SuperAdmin required for deletes).

## Environment

`.env.local` (gitignored; template in `.env.local.example`):

```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
NEXT_MEASUREMENT_ID
NEXT_PUBLIC_DEEPSEEK_API_KEY
NEXT_PUBLIC_DEEPSEEK_MODEL            # default deepseek-chat
NEXT_PUBLIC_OLLAMA_BASE_URL           # default http://localhost:11434
NEXT_PUBLIC_OLLAMA_MODEL              # default llama3
```

Client initialisation is `src/lib/firebase.ts` (`db`, `auth`, storage). Never import a second
Firebase app instance; `getApps()` is already handled there.

## Deploy (project id `fireside-archive`, see `.firebaserc`)

```bash
firebase deploy                                  # hosting + rules + indexes
firebase deploy --only hosting
firebase deploy --only firestore:rules
firebase deploy --only firestore:indexes
```

Hosting serves `out/` (`firebase.json` → `"public": "out"` with SPA rewrites).

### Static export dance (do not "fix" this permanently)

`next.config.ts` intentionally has **no** `output: 'export'`. With it enabled, dynamic routes break
because `generateStaticParams()` only returns placeholder IDs. To publish:

1. temporarily add `output: 'export'` to `next.config.ts`
2. `npm run build` → produces `out/`
3. `firebase deploy --only hosting`
4. **remove** `output: 'export'` and rebuild for normal development

Each `[id]/layout.tsx` exists only to satisfy that export step — leave them in place.

**RAG needs a Node runtime, not static export.** `src/app/api/ai/route.ts` and `src/app/api/qdrant/route.ts`
are dynamic Route Handlers (they hold the server-side `OPENROUTER_API_KEY` and call Ollama/Qdrant). They are
**not** part of `output: 'export'`; a static export build with them present fails. Keep AI/RAG on a Node host
(`next dev` / `next start` / a Node server); the static export is for content browsing only.

## Local emulators

```bash
firebase emulators:start --only firestore,auth
# UI at http://localhost:4000, Firestore 8080, Auth 9099
```

## Known failure modes

| Symptom | Cause |
|---|---|
| `Missing or insufficient permissions` | missing rules block, or query violates read rule |
| `The query requires an index` | missing composite index in `firestore.indexes.json` |
| `Function collection() cannot be called with an empty path` | repository's `collectionName` undefined (used constructor instead of property) |
| `addDoc() called with invalid data: undefined` | factory did not default the field — default to `[]` / `''` / omit |
| Transient `503` on deploy | Google outage — retry, or deploy one target at a time |
