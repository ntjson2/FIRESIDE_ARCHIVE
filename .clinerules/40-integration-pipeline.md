# Fireside Integration Pipeline

The most complex subsystem. Read this before touching
`src/app/admin/fireside-integration/page.tsx`, `src/services/localIntegrationService.ts`,
`src/lib/indexedDb.ts`, or `src/services/pdfParserService.ts`.

## The central contract

**IndexedDB is scratch space; Firestore receives only final atoms.**

| Data | Lives in | Never in |
|---|---|---|
| Raw PDF blobs | IndexedDB | Firestore / repo / git |
| Parsed snippets, images, job cursor, review status | IndexedDB (`integrationDb`, single `ACTIVE_JOB_ID` job) | Firestore |
| `fireside` + `snippet` (+ `deepening`) written on **Approve** | Firestore | IndexedDB only |

Consequence: a reload must be safe. Everything the reviewer does (edit text, delete/restore, change
status, toggle "deepens", add annotations) persists to IndexedDB immediately.

## Workflow (one fireside at a time)

1. Upload `guide.md` + the PDFs it names → `createJob()` (`LocalIntegrationService`).
2. `buildCurrentPlan(job)` computes the page range for the current fireside.
3. **Process This Fireside** → `pdfParserService` extracts text for that range and
   `processCurrentFireside()` groups it into 30–50 word snippets, tagging each with the universal
   category, page number, source PDF, and confidence.
4. Preview + full CRUD (`listSnippetsForFireside`, `updateSnippet`, `deleteSnippet`).
5. **Approve Fireside** → `approveFireside()` writes `fireside` + `snippet` (+ `deepening` when the
   deepens flag is set) to Firestore, then advances the cursor. `skipFireside()` advances without writing.
6. Resume: `getJob()` restores cursor + snippets from IndexedDB.

## guide.md format (parsed by `parseGuide`)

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
<free-form guidance passed to the import step>
```

#### Transition table columns → `TransitionEntry`

| Column | Meaning |
|---|---|
| `#` | 1–7, maps to `UNIVERSAL_FIRESIDE_CATEGORIES[n-1]` (internal key) |
| `Fireside` | display/import name → `TransitionEntry.name`; becomes `fireside.name`, falls back to the category |
| `PDF` / `Page` | source filename + start page |
| trailing columns | `END: N` (or legacy `END N` / `END pg N`) ends the scan on page `N` (sets `endPage`, **caps** the range so it never spills into later PDFs) **and** marks the group's terminal fireside — any table rows after it are ignored. The `Page` cell itself may be `START: N; <descriptor>`; an `END: N; <descriptor>` cell refines where it stops. Descriptors like `At the end of first paragraph`, `At the beginning of …`, or `At the end of the fifth paragraph "quote"` refine the boundary **within** the page (a quoted phrase pins the paragraph that contains it). Any other text (e.g. `VERIFY`) becomes `note`, an amber badge in the UI |

`START`/`END` descriptors split a shared boundary page: e.g. FS2 `START: 16; At the end of first
paragraph` means FS1 keeps p.16 through the first paragraph and FS2 begins after it; `END: 55; At the
end of the fifth paragraph "…"` stops after the paragraph containing that quote. Paragraphs are
recovered from PDF line `y`-gaps (heuristic biased toward whole-page when unsure, so text is never
dropped). Image anchors (`After first image`) are captured and shown but only paragraph/quote anchors
trim deterministically (image anchors fall back to the whole page; a warning is logged).

**Scanned pages use vision extraction.** If a page range has no text layer (`hasTextInRange`), the
pipeline renders pages → **VLM analyst** (OpenRouter Qwen-VL) returns blocks (paragraphs/images/
arrows/captions with bbox + flags) → **monitor** (DeepSeek 4.1 Flash) adds issue flags → snippets and
cropped figures (bbox + rotation) with flags shown as badges; anchors apply on block order (incl.
`After first image`). Models are configured in `/admin/settings` (`visionModel`, `monitorModel`).

Do not remove the `END` handling: without it, ranges run to the start of the next fireside and bleed
across PDFs. Because it also terminates the group, rows must be ordered so the `END` row is the last
fireside to scan.

## Rules for changes here

- Keep parsing pure and inside services (`parseGuide`, `buildCurrentPlan`); the page component
  should only orchestrate and render.
- Never write intermediate parse state to Firestore, even "temporarily".
- `integrationJobs` is a legacy/parallel job record — if you use it, it needs an admin-only rules
  block (already present) and the `status`+`createdAt` composite index.
- New snippet statuses must be added to `SnippetStatus` in `src/types/index.ts` and to the status
  chips in the preview UI; the vocabulary is otherwise closed.
- Annotations: `annotation` + `annotationType` (`grammar | unclear-word | ocr-artifact |
  double-column-mix | other`). Flag uncertainty, do not silently repair text.
- There are **two** import pages: `/admin/integrate` (legacy, single PDF, manual — deprecated) and
  `/admin/fireside-integration` (current). New work goes in the latter only.

## Verification checklist

- [ ] Approve writes one `fireside` and its `snippet`s, and nothing else, to Firestore
- [ ] Approved images are saved locally in IndexedDB (`approvedImages`) — not Firestore (Firebase Storage still pending)
- [ ] Reload mid-review restores cursor + snippet edits
- [ ] `END N` caps the range and terminates the group; `VERIFY` renders as a note badge
- [ ] Indices (`snippet` by `firesideId`) and rules block writes for non-admins
