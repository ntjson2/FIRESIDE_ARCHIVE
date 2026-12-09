# Code Conventions

## TypeScript / React / Next.js 16

- **Strict TS.** No `any` in new code; the only `any`s left are pre-existing casts in
  `BaseRepository.update` and Firestore payloads — do not copy the pattern.
- Interactive pages are **client components**: `'use client'` on line 1 whenever the file uses
  hooks, Firebase, or context. Cannot export `generateStaticParams()` from a client page — that
  is why every dynamic admin route has a sibling `layout.tsx`.
- **`params` is a Promise in Next 16.** Unwrap it:

```tsx
'use client';
import { use } from 'react';

export default function EditSnippetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
}
```

- Use the App Router: `next/link` for navigation, `useRouter()` from `next/navigation`.
- Keep `next.config.ts` free of `output: 'export'` in normal development — see
  `.clinerules/30-firebase.md` for the static-export deploy dance.

## Data access semantics (important)

`BaseRepository` behaviour is **asymmetric on purpose**:

| Method | On error | Implication |
|---|---|---|
| `findAll`, `findById`, `findWhere` | logs, returns `[]` / `null` | callers must handle empty results, not try/catch |
| `save`, `update`, `delete` | logs and **rethrows** | callers must `try/catch` and surface the failure |

Never swallow a write error silently; show the user or rethrow.

## Null-safety on stored content

Firestore documents predate newer fields, so always defend:

```ts
const text = snippet.text?.substring(0, 120) ?? '';
const tags = snippet.tags ?? [];
const name = (item.name || '').trim();
items.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
```

`createdAt` / `updatedAt` are Firestore `Timestamp`s (optional on `BaseEntity`) — sort with
`a.createdAt?.seconds ?? 0`, never `new Date(createdAt)`.

## Auth guard pattern

Every admin page starts with the same guard (no server-side middleware is in use):

```tsx
const { profile, loading } = useAuth();
useEffect(() => {
  if (profile && profile.role !== 'Admin' && profile.role !== 'SuperAdmin') router.push('/');
}, [profile, router]);
```

Roles: `'SuperAdmin' | 'Admin' | 'Participant' | 'Guest'`.

## UI & styling

- Tailwind 4 with theme tokens only: `bg-card`, `bg-muted/30`, `text-muted-foreground`,
  `border-border`, `bg-primary`, `text-primary-foreground`, `text-destructive`.
  **Never hard-code hex colours** in components; colours live in `src/app/globals.css`.
- Reuse `src/components/ui/{button,input,label}.tsx`. Do not add shadcn-style duplicates.
- `Button` supports `variant: 'default' | 'outline' | 'ghost' | 'link' | 'secondary'` and
  `size: 'default' | 'sm' | 'lg' | 'icon'`. There is **no `destructive` variant and no `asChild`**:
  for destructive actions use a raw `<button>` (or ghost variant) with `text-destructive`, and
  wrap links around buttons rather than using `asChild`.
- Icons: `lucide-react` only, sized `h-4 w-4` inline / `h-3 w-3` in badges.
- Page shells: admin `max-w-6xl mx-auto space-y-6`; forms and public pages `max-w-4xl mx-auto`.
- Loading spinner: `<div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />`.
- Join classes with `cn()` from `@/lib/utils`.
- Fonts are IBM Plex Sans / IBM Plex Mono, wired in `src/app/layout.tsx` — don't add font imports.

## Content/UX conventions

- Snippet and deepening bodies are **Markdown**; render with `react-markdown`, never `dangerouslySetInnerHTML`.
- Editing surfaces must keep user edits reversible: anything that mutates parsed content should
  keep the original (see `ParsedChunk.originalContent` / `scanHistory`).
- Status vocabulary is fixed: `IN-REVIEW | APPROVED | REJECTED | MERGED | DEEPENING | UNDER-RESEARCH`.
- Tag association shape: `{ tagId, weight: 1-100, distance: 1-10 }`.
