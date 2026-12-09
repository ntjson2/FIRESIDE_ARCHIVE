---
name: reference-citations
description: Work with the reference system — ReferenceEntity shape, citation formats (APA-7/Chicago/Bahá'í/religious/descriptive), validation statuses, parallel-reference lookup, and the DeepSeek → Ollama → offline AI fallback chain.
---

# References & Citations

## Entity

```ts
interface ReferenceEntity extends BaseEntity {
  title: string;
  sourceType: 'book'|'journal'|'website'|'other'|'bahai-text'|'religious-scripture'|'spiritual-concept'|'oral-tradition';
  citationFormat: 'apa-7'|'chicago'|'bahai'|'religious'|'descriptive'|'custom';

  // academic
  authors?: CitationAuthor[];  // { lastName, initials }
  year?: number; publisher?: string; journal?: string;
  volume?: string; issue?: string; pages?: string; doi?: string; url?: string;
  accessDate?: Timestamp;

  // Bahá'í / spiritual
  speaker?: string; date?: Timestamp; transcribedBy?: string;
  conceptualMeta?: { relatedConcepts: string[]; teachingContext: string; applicableTo: string[] };

  formattedAPA: string;
  validationStatus: 'pending'|'valid'|'invalid'|'offline-check';
  validatedAt?: Timestamp;
  validationErrors?: string[];

  linkedItems?: { itemId: string; itemType: 'snippet'|'deepening'|'media' }[];
  createdBy: string;
}
```

Snippets/deepenings attach references through `ContentReference`:

```ts
{ refId: string; page?: string; context?: string;
  relationshipType?: 'cites'|'illustrates'|'derived-from'|'contradicts'|'extends' }
```

Collection name is **`references`** (plural) — see `firestore.rules`.

## Service API (`import { referenceService } from '@/services/referenceService'`)

| Method | Use |
|---|---|
| `analyzeReference(rawInput)` | advisory breakdown of a messy citation |
| `validateAndFormatReference(rawCitation)` | generic validation → formatted output |
| `validateWithSourceType(...)` | source-type aware validation |
| `validateBahaiText(textName, speaker?)` | Bahá'í texts (speaker/transcription rules) |
| `validateScripture(title, bookChapterVerse)` | scripture citations |
| `validateSpiritualConcept(...)` | conceptual references (no bibliographic source) |
| `validateOralTradition(...)` | talks / pilgrim's notes |
| `rewriteToFormat(...)` | reformat an existing reference |
| `locateReferenceOnline(...)` | crossref → Google Books → AI search chain |
| `checkDuplicate(reference)` | dedupe before saving |
| `findParallelReferences(...)` | `ParallelRefResult` = URL analysis + candidate list + library matches |

All AI-backed calls route through the provider chain (`.clinerules/30-firebase.md`):

1. **DeepSeek** `https://api.deepseek.com/v1`, `NEXT_PUBLIC_DEEPSEEK_MODEL` (default `deepseek-chat`)
   — skipped automatically when the API key is absent.
2. **Ollama** `NEXT_PUBLIC_OLLAMA_BASE_URL` (default `localhost:11434`), `NEXT_PUBLIC_OLLAMA_MODEL`
   (default `llama3`).
3. **Offline mock** — deterministic regex/heuristic fallback so the UI never dead-ends without a network.

When adding a provider, extend the `PROVIDERS` array in `referenceService.ts` and keep the chain
ordered by preference; `callProvider` must return `null` (not throw) so the chain advances.

## Rules of engagement

- **Never invent bibliographic data.** If a field cannot be verified, leave it empty and set
  `validationStatus: 'offline-check'` with an explanatory `validationErrors` entry. Faking a DOI or
  page range is a defect, not a convenience.
- **Scripture and Bahá'í texts must be quoted exactly.** AI may locate and format, never paraphrase.
- Always `checkDuplicate()` before creating a reference from the UI.
- AI suggestions are **advisory**: the reviewer confirms before anything is written to Firestore.
- Keep `formattedAPA` as the canonical rendered string; other formats derive from it plus the
  structured fields.

## UI touchpoints

`/admin/references` (list), `/admin/references/new` and `/[id]` (validate + format + link),
`/admin/snippets/**` and `/admin/deepenings/**` (attach/detach references, "Find Parallels" panel).

## Verification

- [ ] Save a reference with the API key removed → falls back to Ollama, then mock, without crashing
- [ ] Invalid input produces `validationErrors`, not an exception
- [ ] Duplicate title/author is caught before write
- [ ] `npx tsc --noEmit` clean after type changes
