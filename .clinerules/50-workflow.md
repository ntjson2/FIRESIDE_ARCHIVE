# Development Workflow, Environment & Git

## Environment

- **Run every command inside WSL** (Ubuntu), from the repo root
  `/mnt/c/Users/Lenovo/Documents/Bahai/Fireside_Archive_Project`. The Windows side has no working
  Firebase CLI and mixed shells cause path bugs.
- Node 18+ / npm; dependencies are already installed (`node_modules` present).
- One repo, one branch of truth: this directory **is** the git repo. Do not create nested clones,
  nested `.git` directories, or dated copy folders (a `10.19.26/`-style duplicate is what caused
  the previous split-brain).

### Commands

```bash
npm run dev        # Next dev server, http://localhost:3000
npm run lint       # ESLint (flat config: eslint.config.mjs)
npx tsc --noEmit   # type check — the fastest correctness gate
npm run build      # production build; run before any deploy
```

Non-interactive builds must close stdin (`CI=1 … < /dev/null`), otherwise `next build` can hang
after printing `> next build`. Details in `.agents/skills/local-environ/SKILL.md`.

### Windows/DrvFS quirks (these already cost hours once)

- `core.filemode=false` and `core.autocrlf=input` are set in `.git/config` **on purpose**.
  Every file on `/mnt/c` reports mode `755`; without this you will see 100+ phantom
  "modified" files. If `git status` explodes after a fresh clone, re-apply both settings instead of
  committing noise.
- Renaming a *directory* that Windows has an open handle on fails with `Permission denied`.
  Move the directory's **contents** instead, then remove the empty directory.
- `$VAR` expansion inside one-liner shell commands through the tooling wrapper is unreliable;
  for anything with loops/variables, write a small `.sh` file (LF endings — strip CRs with
  `sed -i 's/\r//'`) and run it with `bash`.

## Git

- Branch off `main`; never commit directly to `main`.
- Branch names: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`.
- **Pushing from WSL:** WSL git has no stored credentials (`~/.git-credentials` is empty), so a plain
  `git push` fails with `could not read Username for 'https://github.com'`. Push through the Windows
  client instead — its Credential Manager (`helper = manager`) already holds the GitHub token:

  ```bash
  GIT_TERMINAL_PROMPT=0 "/mnt/c/Program Files/Git/cmd/git.exe" push -u origin <branch> < /dev/null
  ```

  Both clients share the same `.git/config`, so upstream tracking set by either one applies to both.
- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`), matching the
  existing history. Scope optional but preferred: `feat(admin): ...`, `docs(spec): ...`.
- One logical change per commit; keep regenerated/formatting churn out of feature commits.
- No force-push to `main` or to any branch someone else may have pulled.

## Never commit

| Path | Why |
|---|---|
| `.env.local` | live Firebase + DeepSeek credentials |
| `accts.txt` | account credentials |
| `public/RAW-FIRESIDES/*.pdf` | 60 MB+ raw scans; keep them local |
| `node_modules/`, `.next/`, `out/`, `.firebase/`, `TEMP/`, `*.tsbuildinfo` | build/local state |

All of the above are covered by `.gitignore`; `.env.local.example` is deliberately un-ignored so the
template stays in the repo. If a secret ever lands in a commit, say so immediately — rotating the
key is required, history rewriting alone is not enough.

## Definition of done

- [ ] Read `GUIDELINES/GUIDE1.MD` — the work does not conflict with its rules (**of utmost importance**)
- [ ] `npx tsc --noEmit` clean
- [ ] `npm run lint` (plain `eslint`) — **the baseline is not clean**: ~50 pre-existing errors
      (`no-explicit-any`, `prefer-const` in `referenceService.ts`, `firesideIntegrationService.ts`,
      `useOutlineStore.ts`). Your change must not add new errors/warnings; do not "fix the baseline"
      inside an unrelated commit.
- [ ] `npm run build` succeeds
- [ ] Manually exercised the changed page (dev server) — including the non-admin case
- [ ] New collection → `firestore.rules` + `firestore.indexes.json` updated
- [ ] Docs synced:
  - `DOCS/SPEC.md` when behaviour or data model changes
  - `DOCS/ROADMAP.md` when a phase/task completes
  - `DOCS/PROJECT-SUMMARY.md` for user-visible capability changes
  - `AGENTS.md` §6 "Current State" + the gotcha list when you learn something painful
  - `.clinerules/**` and `.agents/skills/**` when a convention or procedure changes
- [ ] No secrets, no raw PDFs, no build output staged

## When unsure

Prefer the pattern already in the codebase over a new abstraction. Read the closest existing admin
page, repository, or service before writing a new one — consistency here is a feature.
