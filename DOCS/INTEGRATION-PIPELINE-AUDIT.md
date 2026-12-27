# Fireside Integration Pipeline — Sanity Check & Recommendations

> **Status:** audit / review (no code changes in this document).
> **Subjects:** `guide.md` method, image capture & association, and other problem areas in
> `src/services/localIntegrationService.ts`, `src/services/pdfParserService.ts`,
> `src/lib/paragraphs.ts`, and `src/app/admin/fireside-integration/page.tsx`.

## Verdict

> **Update:** the scanned-page **vision extraction path** is now implemented — OpenRouter Qwen-VL
> analyst (blocks: paragraphs/images/arrows/captions + bbox/flags) + DeepSeek‑4.1‑Flash monitor
> (issue flags), wired into the review flow (configurable in `/admin/settings`). Approved images are
> saved **locally** in IndexedDB (`approvedImages`, linked to `firesideId`, survives Reset; deletable
> from the "Locally saved images" panel) until Firebase Storage is wired. Still open: Firebase Storage
> persistence, CDN pdf.js worker, guide validation/preview, layout-aware text path.


- **guide.md is a good method conceptually** — a single portable Markdown file with an explicit
  table matches the Markdown-first, mirrorable philosophy and gives predictable, reviewable input.
- **But the implementation is brittle** at the edges (rigid table parsing, silent drops, row `#`
  overloaded as category key, unvalidated anchors, `LLM Instructions` unused).
- **Images are currently a placeholder**: full-page renders, no position, no section association,
  and they are **not persisted on Approve** (they live only in IndexedDB scratch and vanish).
- **The biggest functional risk is OCR / text layer**: `pdfjs` reads only the PDF text layer; pure
  scans yield zero text items → zero snippets. There is no OCR anywhere in the codebase.

---

## 1. Is `guide.md` a good method?

**Yes conceptually.** Strengths: one human-editable source; versionable/diffable; explicit
transition table; `START:` / `END:` descriptors carry per-fireside page + in-page position;
Markdown-first, offline-friendly; doubles as documentation.

### 1.1 Parsing / robustness (current implementation)

| Area | Current behaviour | Risk |
|---|---|---|
| Table detection | regex matches the **exact** header `\| # \| Fireside \| PDF \| Page \|`; column is still named "Page" though it now holds `START: …` | any spacing/name difference silently yields **0 transitions** |
| Row split | `row.split('|').map(trim).filter(Boolean)` | empty cells shift columns; a `\|` inside a quoted descriptor breaks the row; no escaping |
| Row `#` | 1–7 only, **also** the category key `UNIVERSAL_FIRESIDE_CATEGORIES[n-1]` | duplicates collide/overwrite status; rows > 7 (or >7 firesides) dropped silently; fireside identity tied to position |
| `END` | first row with `END` truncates the remaining rows (`transitions.slice(0, endIdx+1)`) | a misplaced `END` silently **loses** later firesides |
| Validation | none before "Create Job" | duplicate `#`, `END < START`, page > PDF pages, PDF filename not uploaded / case mismatch, unparseable descriptor — all silent or fail later |
| `## LLM Instructions` | parsed into `job.guideInstructions` | **nothing reads it** in the local pipeline → documented feature with no behaviour |
| PDF list | must match `## PDF Files` exactly | case/whitespace mismatch → "Missing PDF" warning only at process time |

**Recommendations:** tolerant header match (accept `Start`/`Page`, flexible spacing); parse by
header column map rather than fixed split; escape/trim empty cells; validate on import and show a
**parsed-plan preview** (firesides + page/anchor ranges) before Create; warn explicitly when rows are
dropped (after `END`) or categories collide; either wire `LLM Instructions` into the pipeline or
stop documenting it as functional.

### 1.2 Boundary descriptors (anchors)

Implemented (`src/lib/paragraphs.ts`): `parseAnchor` → `{ kind: 'paragraph' | 'image' | 'unknown',
selector, fallback, place }`; selectors `first` / `last` / `nth` / `quote`; place `after` / `before`.

| Descriptor | Current behaviour |
|---|---|
| `At the end of first paragraph` | paragraph `nth 1`, place `after` — works |
| `At the beginning of …` | place `before` — works |
| `At the end of the fifth paragraph "quote"` | quote selector pins the containing paragraph; **falls back to ordinal** if quote not found |
| `After first image` | parsed as **image** anchor — **captured/displayed only, not auto-applied** (logs a warning; row falls back to whole page) |

**Limitations / risks**
- Quote matching is naive (lowercase + whitespace + smart-quote normalisation only). Line-break
  hyphenation, punctuation changes, OCR variants → falls back to ordinal; if there is no ordinal it
  does nothing silently.
- Paragraph detection is a vertical-gap heuristic (`threshold = max(avgFont × 2, 1)`); biased toward
  fewer breaks (safe, no text loss) but does **not** understand **two-column layouts** (text items
  carry only `y`, no `x`, so columns interleave when sorted).
- No concept of **sections/headings** — descriptors like "after the heading" can't be expressed.
- The documented format promises image anchors but the engine doesn't apply them → expectation gap.
- `After first image` is implementable only after the parser captures per-image position/bbox
  (see §2).

---

## 2. Images: current capture, association, persistence

### What the code actually does today

1. `pdfParserService.parsePdf` loops **every page** of the PDF. For operator-list entries `82`/`87`
   (hardcoded paint-image codes) it calls `extractImageFromPage()` — which **renders the entire page
   to a canvas** and returns a full-page PNG. It does **not** extract the embedded image or its
   bounds. Per image-op on a page → duplicate full-page renders; always `y: 0`; no x/bbox;
   `width/height` = page viewport.
2. `localIntegrationService.processCurrentFireside` keeps images whose `pageNumber` falls in the
   plan's `[startPage, endPage]`. **Anchors/trims apply to text only** → an image on a shared boundary
   page appears for **both** neighbouring firesides.
3. Images are stored in IndexedDB as `LocalIntegrationImage { fireside (category), dataUrl,
   pageNumber, sourcePdf, order }` — a flat list. There is **no link to a snippet or section**
   (no section model exists), no position relative to text, no keep/delete control in the review UI
   (only thumbnails are rendered).
4. `approveFireside` writes **only** `fireside` + `snippet` (+ `deepening`). It **never reads images**
   → no Storage upload, no `Media` doc, no `Snippet.mediaIds`. Approved firesides **lose their
   images**; scratch images disappear on Reset / new job.

**Conclusion:** images are currently not truly captured (full-page renders, duplicated, no position),
not associated with any fireside *section*, and not persisted.

### Recommended image design

1. **Separate two concepts:** *page scans* (full page, for OCR/preview) vs *figure assets*
   (embedded images). For figures, read the image objects + transform matrix from the operator list
   to get the real **bbox/x/y**, and render/crop just that region at native resolution (use
   `pdfjs` `OPS.*` constants, not magic numbers). No whole-page PNGs, no duplicates.
2. **Shared reading-order model:** give snippets and figures a common position (`page`, `y`) so
   figures interleave in the flow where they appear; carry `sourcePdf`, `page`, `y`, `bbox`.
3. **Apply anchors to images too** — drop figures before a start anchor / after an end anchor on
   boundary pages (fixes duplication); this also makes `After first image` implementable (needs y).
4. **Review UI:** show figures inline in the snippet flow with keep/delete (optional crop);
   manual "attach to snippet N" fallback.
5. **Persist on Approve:** upload kept images (Storage or `media` collection), create `Media` docs,
   link via `Snippet.mediaIds` (or embed in the Markdown); discard rejected ones.
6. **Storage hygiene:** IndexedDB should hold references/thumbnails, not many full-page base64 PNGs
   (quota risk).

---

## 3. Other areas of need

### P0 — functional blockers

- **OCR dependency.** `pdfjs` only reads the PDF text layer. The guide literally says "scanned
  fireside collections"; pure scans have **no text layer**, so `textItems` is empty → **zero
  snippets** (and only a full-page image). There is no OCR anywhere in the codebase. Needs either
  (a) a documented requirement that PDFs are OCR'd + a hard warning when a page yields 0 text, or
  (b) offline OCR (tesseract.js/WASM) or LLM-vision extraction (the SPEC's DeepSeek/Gemini path is
  not wired into the local service).
- **Persist images on Approve** (§2) — currently data loss.
- **PDF worker from CDN & version mismatch:** `pdfParserService` sets
  `GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/…/pdf.js/4.7.76/pdf.worker.min.mjs'`
  while `pdfjs-dist` is `^5.6.205`. Breaks offline/self-contained (v2 goal), CSP, and risks parsing
  failures. Bundle the matching local worker (`/public` or `new URL(...)`).

### P1 — correctness / performance

- **Two-column / layout:** text items capture only `y` (no `x`); sorting by `y` alone scrambles
  multi-column pages and breaks the paragraph heuristic. Capture `x` and detect columns.
- **Repeated full-PDF parsing:** `parsePdf` parses **all pages** each call, and
  `processCurrentFireside` calls it once **per plan**; image extraction re-renders a page on every
  image op. On a large scan this is very slow. Parse once/cache per job (or parse only the requested
  page range) and extract images once per page.
- **IndexedDB / storage cost:** full-page base64 PNGs × duplicates × boundary-page overlap →
  quota pressure.
- **Guide validation + preview:** validate the table and anchors before Create; warn on dropped rows
  / `END` not last / duplicate `#` / `END < START` / page out of range / missing PDFs / 0-text pages;
  show the parsed plan (firesides + page/anchor ranges) for confirmation.
- **Snippet quality:** `groupIntoSnippets` joins lines with spaces, 30–50 words, sentence-end flush —
  loses paragraphs/Markdown; `isBold`/`fontSize` are available but unused (headings not detected);
  no hyphenation repair; no running-header/footer/page-number filtering; can split mid-sentence.
- **`LLM Instructions` unused** — wire it in or remove it from the documented format.
- **7-fireside limit / positional categories** — row `#` both keys categories and caps at 7;
  consider arbitrary rows with an explicit category/name column.
- **Anchor coverage** — implement `After first image` (needs bbox); add heading anchors; make quote
  matching tolerant (punctuation/hyphenation/OCR); surface plan so boundaries can be verified first.

### P2 — polish

- Tolerant table header (`Start` or `Page`, flexible spacing); escape quotes/`|`; empty cells.
- Image keep/delete controls; dedupe identical renders; `Date.now()`-based `localId`s can collide
  within one tick.
- Reorder support in review; per-page/word sanity stats; clearer job-log errors.
- Fixture-based tests (tiny guide + tiny PDF with known paragraphs/images); current parser/anchor/
  planner logic is only verified by ad-hoc harnesses.

---

## 4. Suggested order of work

1. **Scanner-safe text:** warn + OCR path (or enforce OCR'd PDFs) — otherwise nothing works on
   real scans.
2. **Images done properly:** real figure bbox/x/y capture; apply anchors to images; persist kept
   images on Approve (Media/Storage + `Snippet.mediaIds`); fixes `After first image`.
3. **Local pdf.js worker** + parse-once/caching (offline + performance).
4. **Guide validation + parsed-plan preview**; surface dropped rows and warnings.
5. **Layout-aware text (`x`/columns) + structure-aware snippetization** (paragraphs/headings,
   header/footer filtering).
6. **Wire or drop `LLM Instructions`**; then P2 polish + tests.

---

## 5. Reference map

| Concern | File(s) |
|---|---|
| Guide parsing / anchors / planner / approve | `src/services/localIntegrationService.ts`, `src/lib/paragraphs.ts`, `src/types/index.ts` |
| PDF text + image extraction, worker | `src/services/pdfParserService.ts` |
| Scratch storage (IndexedDB) | `src/lib/indexedDb.ts` |
| Review UI, badges, help text | `src/app/admin/fireside-integration/page.tsx` |
| Format documentation | `DOCS/SPEC.md` §13.3, `AGENTS.md`, `.clinerules/40-integration-pipeline.md`, `.agents/skills/fireside-integration-pipeline/SKILL.md` |

> Related: `DOCS/V2-SELF-CONTAINED.md` (packaging the stack into a self-contained Docker deployment).
