# Architecture & Layering

Strict **Repository + Factory + Service** layering on top of the Next.js App Router.

```
UI          src/app/**            route pages (App Router)
            src/components/**     Navbar + ui primitives
            src/context/**        AuthContext, ThemeContext
Service     src/services/**       cross-cutting logic, orchestration, AI calls
Repository  src/repositories/**   ALL Firestore data access
Factory     src/factories/**      entity construction + validation
Types       src/types/index.ts    every interface/type for the domain
Lib/Store   src/lib/**, src/store/**
```

## Non-negotiable rules

1. **No `firebase/firestore` calls in pages/components.** Import a repository singleton from
   `@/repositories`. The one sanctioned exception is `src/context/AuthContext.tsx`, which reads
   the `user` profile document directly with `getDoc` because it runs before any profile exists.
2. **Construct entities through factories**, then persist: `factory.create(data)` → `repo.save()`.
   Factories add defaults and throw on missing required fields.
3. **Cross-entity logic belongs in a service**, never duplicated inside a page. Examples:
   `referenceService` (citations + AI verification), `localIntegrationService` (IndexedDB pipeline),
   `pdfParserService` (PDF → text), `firesideIntegrationService` (job bookkeeping).
4. **All shared types go in `src/types/index.ts`.** Do not declare domain interfaces inside pages.
5. **`src/services/firestoreService.ts` only re-exports repositories** under legacy `*Service`
   names for backward compatibility. New code imports from `@/repositories` directly.

## Adding a new entity (the full checklist)

1. `src/types/index.ts` — `export interface Foo extends BaseEntity`
2. `src/factories/FooFactory.ts` — `extends BaseFactory<Foo>`, validate required fields
3. `src/factories/index.ts` — export the factory
4. `src/repositories/FooRepository.ts` — `protected collectionName = 'foo'` (property, **not**
   constructor arg — `BaseRepository` takes no constructor arguments)
5. `src/repositories/index.ts` — export class **and** singleton (`export const fooRepository = new FooRepository()`)
6. `firestore.rules` — add a `match /foo/{fooId}` block with the exact collection name
7. `firestore.indexes.json` — add a composite index for any query that combines `where` + `orderBy`
8. Admin UI under `src/app/admin/foo/**` + a `Navbar` dropdown entry
9. Sync docs per `.clinerules/50-workflow.md`

## Directory map (public vs admin)

```
src/app/
├── (auth)/            login, signup, shared layout
├── admin/
│   ├── deepenings/            CRUD
│   ├── families/              CRUD (FiresideFamily)
│   ├── fireside-integration/  ← PDF batch import pipeline (current)
│   ├── firesides/             CRUD
│   ├── integrate/             ← legacy single-PDF import (deprecated; do not extend)
│   ├── references/            CRUD + validation
│   ├── snippets/              CRUD
│   └── tags/                  CRUD
├── firesides/         public list + detail
├── snippets/          public snippet detail
├── profile/
└── page.tsx           dashboard/home
```

## Where does this go?

| Need | Location |
|---|---|
| New Firestore-backed entity | type → factory → repository → rules → index → page |
| New admin screen | `src/app/admin/<feature>/page.tsx` + Navbar entry + auth guard |
| New AI behaviour | `src/services/referenceService.ts` (provider chain) or a new service; never in a component |
| New outline behaviour | `src/store/useOutlineStore.ts` + `src/app/...` consumer |
| New shared UI primitive | `src/components/ui/` (only if a real primitive is missing) |
| New helper | `src/lib/utils.ts` |
| Data migration / seed | `src/lib/seed.ts`, invoked from an admin page |

## Naming

- Files: `PascalCase.tsx` for components, `PascalCase.ts` for classes, `camelCase.ts` for services.
- Repositories export a class plus a lowercase singleton (`firesideRepository`).
- Collection names are lowercase (and plural where the model already is: `references`,
  `integrationJobs`).
