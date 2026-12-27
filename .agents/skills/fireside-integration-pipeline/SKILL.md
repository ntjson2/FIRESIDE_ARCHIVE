---
name: fireside-integration-pipeline
description: Operate, extend, or debug the guide-driven PDF import pipeline at /admin/fireside-integration (guide.md parsing, IndexedDB scratch state, snippet review, approve-to-Firestore) including END N terminal-fireside hints and VERIFY notes.
---

# Fireside Integration Pipeline

Entry point: `src/app/admin/fireside-integration/page.tsx`
Engine: `src/services/localIntegrationService.ts`
Scratch store: `src/lib/indexedDb.ts` (`integrationDb`, one job with `ACTIVE_JOB_ID`)
PDF text: `src/services/pdfParserService.ts`

## Mental model

```
guide.md + PDFs  →  IndexedDB (job, pdf blobs, parsed snippets/images)  →  review  →  Firestore (fireside + snippets)
                        ^ all intermediate state                                     ^ final atoms only
```

Nothing intermediate is ever written to Firestore. A browser reload must lose nothing — everything
the reviewer changes is persisted to IndexedDB on the spot.

## Driving the UI

1. **Import Guide** — upload `guide.md` and the PDFs it references (`createJob`).
2. **Build Plan** — `buildCurrentPlan(job)` computes `{ category, pdfFilename, startPage, endPage }`
   for the current fireside.
3. **Process This Fireside** — `processCurrentFireside(job)` extracts the page range and splits it
   into snippets with category, confidence, page number, source PDF.
4. **Review** — edit text, delete/restore, mark as deepening, annotate, change category.
   (`listSnippetsForFireside`, `updateSnippet`, `deleteSnippet`)
5. **Approve** — `approveFireside(job)` writes `fireside` + `snippet`s (+ `deepening`s) to Firestore
   and advances the cursor; `skipFireside(job)` advances without writing.
6. **Resume** — `getJob()` restores cursor and reviewed snippets.

## guide.md format

```markdown
# Fireside Family: B. Martensen Fireside

## Fireside Transitions
| # | Fireside | PDF | Page |
|---|----------|-----|------|
| 1 | Why Life | KIC Document 0001.pdf | START: 1; After first image |
| 2 | The Proofs for Jesus Christ | KIC Document 0001.pdf | START: 16; At the end of first paragraph | VERIFY |
| 3 | The Proofs for The Bab and Baha'u'Allah | KIC Document 0001.pdf | START: 44; At the end of first paragraph | END: 55; At the end of the fifth paragraph "world will belong to it." |

## PDF Files
- KIC Document 0001.pdf

## LLM Instructions
Keep the speaker's phrasing; do not modernise quotes.
```

Column semantics:

| Column | Maps to |
|---|---|
| `#` | `UNIVERSAL_FIRESIDE_CATEGORIES[n-1]` (internal category key, 1–7) |
| `Fireside` | `TransitionEntry.name` → becomes `fireside.name`; falls back to the category |
| `PDF` | `pdfFilename` (must appear under `## PDF Files`) |
| `Page` | `START: N; <descriptor>` → `pageNumber` + `startDetail` (a plain number still parses) |
| `END: N; <descriptor>` | `endPage` (+ `endDetail`) — ends the scan on page `N`; **also marks the terminal fireside of the group**, so rows after it are dropped. Legacy `END N` / `END pg N` still parses |
| descriptors | `startDetail` / `endDetail` — e.g. `At the end of first paragraph`, `At the beginning of …`, `At the end of the fifth paragraph "quote"` (quote pins the paragraph; falls back to the ordinal), `After first image` (captured; not auto-applied yet) |
| any other text | `note` — surfaced as an amber badge (e.g. `VERIFY`) |

`START:`/`END:` descriptors were added late; the parser tolerates extra trailing columns. Do not
"clean up" the guide by removing them. Keep the `END` row last — it terminates the group. A shared
boundary page is split at the paragraph (e.g. FS2 `START: 16; At the end of first paragraph` → FS1
keeps p.16 through the first paragraph, FS2 begins after it; `END: 55; At the end of the fifth
paragraph "…"` → FS3 stops after the paragraph containing that quote). Image anchors are captured but
only paragraph/quote anchors trim deterministically (a warning is logged for the rest).

## Adding a new fireside family

1. Write the guide in `TEMP/guide.md` (ignored path, good for drafts) using the format above.
2. Verify every PDF filename in the table exists under `## PDF Files`.
3. Number rows 1–7 in the order they should be processed.
4. Upload via `/admin/fireside-integration` as an admin.
5. Approve fireside by fireside; check `/firesides/<id>` after the first approve before continuing.

## Debugging

- **Stuck mid-job**: DevTools → Application → IndexedDB → `fireside-integration` (job record + stores).
  `resetJob()` clears the active job; the UI exposes a reset button.
- **Wrong page range**: log `buildCurrentPlan` output; compare with guide rows; confirm `pageCount`
  from `getPdfPageCount`.
- **Garbage text**: PDF is a scan/image — `pdfParserService` cannot OCR; that content must be typed
  or handled as an image chunk.
- **Approve writes nothing**: check the Firestore rules block for `fireside`/`snippet` (admin only) and
  that `profile.role` is `Admin`/`SuperAdmin`.

## Change checklist

- [ ] Parsing stays in services; the page only orchestrates and renders
- [ ] No Firestore writes before Approve
- [ ] New fields added to `indexedDb.ts` types **and** to the GraphQL-free migration path (defaults on read)
- [ ] `SnippetStatus` vocabulary respected (`IN-REVIEW`, `APPROVED`, `REJECTED`, `MERGED`, `DEEPENING`, `UNDER-RESEARCH`)
- [ ] `npx tsc --noEmit` and `npm run build` clean
- [ ] `DOCS/SPEC.md` §13 and `AGENTS.md` updated for behaviour changes

Deprecated sibling: `/admin/integrate` (single manual PDF). Do not extend it.
