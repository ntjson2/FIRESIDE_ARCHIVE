---
name: firebase-operations
description: Firestore configuration, security rules, indexes, auth/roles, batch and transaction operations, and the specific error messages this project hits.
---

# Firebase Operations

## Client

`src/lib/firebase.ts` already initialises the app (`getApps()` guarded) and exports `db`, `auth`,
`storage`. Never call `initializeApp` elsewhere.

## Security rules — the only file (`firestore.rules`)

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAuthenticated() { return request.auth != null; }
    function isAdmin() {
      return isAuthenticated() &&
        get(/databases/$(database)/documents/user/$(request.auth.uid)).data.role in ['Admin','SuperAdmin'];
    }
    function isSuperAdmin() {
      return isAuthenticated() &&
        get(/databases/$(database)/documents/user/$(request.auth.uid)).data.role == 'SuperAdmin';
    }
    function isOwner(userId) { return isAuthenticated() && request.auth.uid == userId; }
  }
}
```

Per-collection policy in force:

| Collection | Read | Write |
|---|---|---|
| `user` | authenticated | owner/admin update; SuperAdmin delete |
| `firesideFamily`, `fireside`, `snippet`, `deepening`, `supportingMaterial`, `tag`, `media`, `references` | public | `isAdmin()` |
| `comment` | public | authenticated create; owner/admin update+delete |
| `outline` | `isPublic == true` or owner | authenticated create; owner update/delete |
| `integrationJobs` | admin | admin |
| `auditLog` | admin | never (server-side only) |

## Queries must respect read rules

```ts
// BAD — outlines are not publicly listable
const all = await outlineRepository.findAll();

// GOOD
const publicOnes = await outlineRepository.findWhere('isPublic', '==', true);
const mine = await outlineRepository.findWhere('userId', '==', uid);
```

## Composite indexes (`firestore.indexes.json`)

Any query that filters **and** sorts needs one. Current file has
`integrationJobs(status ASC, createdAt DESC)`. Missing index = runtime `failed-precondition`
with a console URL that can auto-create it. Add to the file so it deploys with the repo:

```bash
firebase deploy --only firestore:indexes
```

## Batch / transaction (when a single write is not enough)

```ts
import { writeBatch, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const batch = writeBatch(db);
updates.forEach(u => batch.update(doc(db, 'snippet', u.id), u.data));
await batch.commit();
```

Use `runTransaction` when a decision depends on the current value (counters, approval cursors).
Prefer one repository call per document for normal CRUD; batches are for migrations and bulk edits.

## Auth & roles

- `AuthContext` exposes `{ user, profile, loading }`; `profile.role` is
  `'SuperAdmin' | 'Admin' | 'Participant' | 'Guest'`.
- Profile document: `user/{uid}` — read directly with `getDoc` inside `AuthContext` (the single
  sanctioned bypass of the repository layer).
- New accounts are created as `Participant`; promotion is a manual Firestore edit.
- Guard admin pages client-side (see `crud-page-builder`); there is no middleware.

## Error → cause table

| Error | Cause | Fix |
|---|---|---|
| `Missing or insufficient permissions` | no rules block, or query violates read rule | add/adjust `match` block; rewrite query |
| `The query requires an index` | missing composite index | add to `firestore.indexes.json`, deploy |
| `Function collection() cannot be called with an empty path` | repository `collectionName` undefined | use the class property, not a constructor arg |
| `addDoc() called with invalid data: undefined` | factory left a field undefined | default `[]`, `''`, or omit |
| `Cannot read properties of undefined` | legacy document missing a newer field | optional chaining + fallbacks |
| Rules deploy `503` | transient Google outage | retry, or deploy rules and hosting separately |

## Local emulators

```bash
firebase emulators:start --only firestore,auth
# Emulator UI http://localhost:4000 · Firestore 8080 · Auth 9099
```

Point the app at them by uncommenting `connectFirestoreEmulator` / `connectAuthEmulator` in
`src/lib/firebase.ts` **temporarily** — do not commit that change.

## Seeding

`src/lib/seed.ts` creates starter tags/snippets through factories + repositories, triggered from an
admin page. Keep it idempotent (`findByName` before `save`) so re-running does not duplicate data.
