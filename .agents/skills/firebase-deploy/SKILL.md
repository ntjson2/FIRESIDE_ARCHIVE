---
name: firebase-deploy
description: Build and deploy the Next.js app to Firebase Hosting plus Firestore rules and indexes, including the required static-export toggle and post-deploy verification.
---

# Firebase Deploy

Project: **`fireside-archive`** (`.firebaserc`). Hosting serves `out/` (`firebase.json`).

## Pre-flight

```bash
cd /mnt/c/Users/Lenovo/Documents/Bahai/Fireside_Archive_Project
git status -sb          # know exactly what is being shipped
npx tsc --noEmit        # must be clean
npm run lint
firebase login:list     # must show an account
firebase use fireside-archive
```

## Static export dance (required — do not commit `output: 'export'`)

`next.config.ts` intentionally omits `output: 'export'`, because exported builds break dynamic admin
routes (`generateStaticParams()` can only emit placeholder ids). The `[id]/layout.tsx` files exist
solely to keep that export path compiling.

```bash
# 1. temporarily enable export
#    next.config.ts  →  const nextConfig: NextConfig = { output: 'export', turbopack: { root: __dirname } };
npm run build                 # writes out/
firebase deploy --only hosting

# 2. revert next.config.ts and rebuild for local development
npm run build
```

Forgetting step 2 leaves dynamic routes broken in dev — the single most common deploy mistake here.

## Deploy targets

```bash
firebase deploy                                  # everything
firebase deploy --only hosting
firebase deploy --only firestore:rules
firebase deploy --only firestore:indexes
```

Deploy rules/indexes **before** hosting whenever the release depends on a new collection or index.
If a deploy fails with `503`, retry — Google-side outage, not your config.

## Post-deploy smoke test

- [ ] `/` loads and lists firesides
- [ ] `/firesides/<id>` renders snippets (Markdown) — confirms Firestore reads work
- [ ] `/login` signs in; navbar shows the admin dropdown for an Admin account
- [ ] `/admin/snippets` lists data (proves rules/indexes shipped)
- [ ] `/admin/fireside-integration` loads without console errors
- [ ] Browser console free of `Missing or insufficient permissions`

## Rollback

```bash
firebase hosting:releases:list
firebase hosting:rollback          # reverts to the previous hosting release
```

Rules and indexes have no rollback command — fix forward by editing `firestore.rules` /
`firestore.indexes.json` and redeploying.

## Never ship

`.env.local`, `accts.txt`, `public/RAW-FIRESIDES/*.pdf`, `TEMP/`. `.gitignore` covers them; verify with
`git status --porcelain` before building a release.
