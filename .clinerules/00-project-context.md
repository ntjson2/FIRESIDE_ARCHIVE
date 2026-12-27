# Fireside Archive — Project Context

**Fireside Archive** archives BUPC (Bahá'í) fireside teaching material: short talks and deeper
research ("deepenings") stored as atomic **snippets** (Markdown) that are assembled into teaching
**outlines**.

## Guiding principle

> The system exists to support teaching and consultation, not to replace them.

- Markdown-first, portable, mirrorable offline.
- AI is **augmented, not depended upon** — every AI feature must degrade to a manual path.
- AI may summarize, tag, and cite; it must **never invent, rewrite, or "improve" scripture**,
  and must never overwrite source text.
- Content is religious material for a specific community. Treat transcriptions reverently:
  preserve wording, do not silently "fix" quotes, and flag uncertainty (e.g. a `VERIFY` note)
  instead of guessing.

## Project guidelines — of utmost importance

`GUIDELINES/` (start with `GUIDELINES/GUIDE1.MD`) holds the project's **foundational assumptions**
and **content-management / usage rules** (`CM-1…CM-4`, `UG-1…UG-4`). It is **of utmost importance
for every activity — helping, research, and general work**:

- Read `GUIDELINES/GUIDE1.MD` before responding to questions, doing research, producing content,
  or advising.
- Treat §1 (Foundational assumptions) as given — do not argue, rewrite, or contradict it.
- Follow the rule IDs; cite the ID when explaining a constraint.
- Preserve wording (especially scripture); flag uncertainty instead of guessing; no silent deviations.
- If a request conflicts with `GUIDELINES/`, say so and follow the guidelines.

## Stack (versions are pinned in `package.json`)

| Layer | Technology |
|---|---|
| Framework | Next.js 16.1.1 (App Router) + TypeScript (strict) + React 19 |
| Styling | Tailwind CSS 4 (`@tailwindcss/postcss`) with theme tokens in `src/app/globals.css` |
| Database | Firebase Firestore |
| Auth | Firebase Auth (email/password + Google SSO) |
| State | Zustand (`src/store/useOutlineStore.ts`) + React Context (`AuthContext`, `ThemeContext`) |
| Markdown | `react-markdown`; PDF parsing `pdfjs-dist` |
| Editor | Tiptap 3 + dnd-kit (installed, outline editor UI not built yet) |
| Icons | `lucide-react` only |
| AI | DeepSeek (primary) → Ollama (local fallback) → offline mock |

## Where the truth lives

| Document | Purpose |
|---|---|
| `GUIDELINES/` | **Of utmost importance.** Project content & usage guidelines (foundational assumptions + `CM-`/`UG-` rules). Read `GUIDELINES/GUIDE1.MD` first. |
| `AGENTS.md` | Long-form handoff guide: architecture, pipeline, hard-won gotchas. **Read before large changes.** |
| `DOCS/SPEC.md` | Authoritative technical spec (data model, references, pipeline §13) |
| `DOCS/ROADMAP.md` | Phases and what is done / next |
| `DOCS/PROJECT-SUMMARY.md` | Non-technical overview |
| `.clinerules/` | Short, normative rules — this directory. Prefer these over prose when they conflict. |
| `.agents/skills/` | Step-by-step procedures. Load the matching skill before writing a feature. |

## Current state (see `AGENTS.md` §6 and `DOCS/ROADMAP.md` for detail)

Working and deployed: auth + roles, full admin CRUD (families, firesides, snippets, deepenings,
references, tags), reference system with APA-7/Chicago and a provider fallback chain, the
guide-driven **Fireside Integration Pipeline** (`/admin/fireside-integration`), and the open-source
**RAG stack** (Qdrant + Ollama embeddings + OpenRouter chat via `/api/ai` + `/api/qdrant`, UI at
`/admin/rag` and `/admin/settings`).

Not built yet: outline editor UI, Tiptap integration, export system.

## Two rules that override convenience

1. **Never commit secrets.** `.env.local`, `accts.txt`, and `public/RAW-FIRESIDES/` stay local
   (see `.clinerules/50-workflow.md`).
2. **Never break the layering.** UI → Service → Repository → Factory → Firestore
   (see `.clinerules/10-architecture.md`).
