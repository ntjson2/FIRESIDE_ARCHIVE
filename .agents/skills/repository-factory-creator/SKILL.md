---
name: repository-factory-creator
description: Add a new Firestore-backed entity: type, Factory, Repository, singleton exports, security rules, and composite indexes — following the exact BaseRepository/BaseFactory APIs in this repo.
---

# Repository & Factory Creator

Use when adding a new persisted entity (new collection) or extending data access for an existing one.

## Step 1 — Type (`src/types/index.ts`)

```ts
export interface Foo extends BaseEntity {
  name: string;
  description: string;
  mediaIds?: string[];
  visibility?: 'public' | 'private';
}
```

`BaseEntity` already provides `id: string`, `createdAt?: Timestamp`, `updatedAt?: Timestamp`.
Never redeclare those.

## Step 2 — Factory (`src/factories/FooFactory.ts`)

```ts
import { Foo } from '@/types';
import { BaseFactory } from './BaseFactory';

export class FooFactory extends BaseFactory<Foo> {
  create(data: Partial<Foo>): Omit<Foo, 'id' | 'createdAt' | 'updatedAt'> {
    this.validateRequired(data, ['name', 'description']);

    return {
      name: data.name!,
      description: data.description!,
      mediaIds: data.mediaIds ?? [],
      visibility: data.visibility ?? 'public',
    };
  }
}
```

Then in `src/factories/index.ts`:

```ts
export { FooFactory } from './FooFactory';
```

`BaseFactory` offers only `validateRequired(data, fields)` (throws `Missing required fields: ...`) and
`addTimestamps(data)`. Always default arrays to `[]` — `undefined` breaks `addDoc`.

## Step 3 — Repository (`src/repositories/FooRepository.ts`)

```ts
import { Foo } from '@/types';
import { BaseRepository } from './BaseRepository';

export class FooRepository extends BaseRepository<Foo> {
  protected collectionName = 'foo';   // PROPERTY, not a constructor argument

  async findByName(name: string): Promise<Foo | null> {
    const results = await this.findWhere('name', '==', name);
    return results[0] ?? null;
  }
}

export const fooRepository = new FooRepository();
```

Inherited API (no overrides needed):

| Method | Notes |
|---|---|
| `findAll(constraints?: QueryConstraint[])` | returns `[]` on error |
| `findById(id)` | returns `null` on error |
| `findWhere(field, operator, value)` | returns `[]` on error |
| `save(data: Omit<T,'id'>)` | sets `createdAt`/`updatedAt` via `serverTimestamp()`; returns new id |
| `update(id, data: Partial<T>)` | bumps `updatedAt`; **throws** |
| `delete(id)` | **throws** |

For sorted reads pass constraints:

```ts
import { orderBy, where, limit } from 'firebase/firestore';
await fooRepository.findAll([where('visibility', '==', 'public'), orderBy('name', 'asc')]);
```

## Step 4 — Register the singleton (`src/repositories/index.ts`)

```ts
export { FooRepository, fooRepository } from './FooRepository';
```

**Circular-import caveat:** `TagRepository` is imported as a class first and instantiated in
`index.ts` (`export const tagRepository = new TagRepositoryClass();`) because the repository imports
`tagRepository` from the index for counter updates. If a new repository needs a sibling singleton at
module scope, follow the same lazy pattern instead of a plain `export const`.

## Step 5 — Security rules (`firestore.rules`)

```
match /foo/{fooId} {
  allow read: if true;
  allow write: if isAdmin();
}
```

Collection name must match `collectionName` exactly (`references`, `integrationJobs` are the unusual ones).

## Step 6 — Composite index (`firestore.indexes.json`)

Required for any query combining `where` + `orderBy`:

```json
{ "collectionGroup": "foo", "queryScope": "COLLECTION",
  "fields": [ { "fieldPath": "status", "order": "ASCENDING" },
              { "fieldPath": "createdAt", "order": "DESCENDING" } ] }
```

Deploy with `firebase deploy --only firestore:indexes`.

## Checklist

- [ ] `extends BaseEntity`
- [ ] Factory validates required fields and defaults arrays
- [ ] `collectionName` as a property
- [ ] Class **and** singleton exported from `src/repositories/index.ts`
- [ ] Factory exported from `src/factories/index.ts`
- [ ] Rules block added (and deployed, or emulated)
- [ ] Composite index added for every `where + orderBy` query
- [ ] Admin page built via `crud-page-builder`
