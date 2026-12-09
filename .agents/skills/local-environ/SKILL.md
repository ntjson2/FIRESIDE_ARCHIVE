---
name: local-environ
description: Set up, run, and troubleshoot this project's local environment in WSL (Next.js dev server, type check, lint, build, Firebase CLI) on the Windows-mounted repo at /mnt/c.
---

# Local Environment (WSL + Windows-mounted repo)

Use this skill when a command fails, when starting a session, or before claiming something "works".
**All terminal work happens in WSL** — npm, git, and the Firebase CLI included.

## Canonical repo path

```
/mnt/c/Users/Lenovo/Documents/Bahai/Fireside_Archive_Project
```

This directory is the git repo root **and** the VS Code workspace folder.

## First steps of any session

```bash
cd /mnt/c/Users/Lenovo/Documents/Bahai/Fireside_Archive_Project
git status -sb                   # branch + dirty files
git config --get core.filemode   # must print: false
git config --get core.autocrlf   # must print: input
node -v && npm -v
```

If `core.filemode` is unset after a fresh clone, every file shows as modified (`100644 → 100755`).
Fix instead of committing:

```bash
git config core.filemode false
git config core.autocrlf input
```

## Install / run

```bash
npm install          # idempotent; node_modules is usually already present
npm run dev          # http://localhost:3000  (Next 16 dev server)
npx tsc --noEmit     # type check — run after every non-trivial edit
npm run lint         # eslint (flat config) — baseline has ~50 pre-existing errors; don't add more
npm run build        # production build; required before deploy
```

`npm run build` writes `.next/`. A static export writes `out/` — see the `firebase-deploy` skill.

When running the build from a non-interactive shell, **close stdin and set `CI=1`**, otherwise
`next build` can sit idle forever after printing `> next build`:

```bash
CI=1 NEXT_TELEMETRY_DISABLED=1 npx --no-install next build < /dev/null > /tmp/build.log 2>&1
# then read /tmp/build.log; a successful run ends with "BUILD_EXIT:0" / route table, ~25s
```

## Environment variables

`.env.local` must exist (gitignored). Start from the committed template:

```bash
cp .env.local.example .env.local     # then fill real values
```

Required keys are listed in `.clinerules/30-firebase.md`. After editing `.env.local`, **restart the
dev server** — `NEXT_PUBLIC_*` values are inlined at build time.

## Firebase CLI

```bash
firebase --version
firebase login                        # once per machine
firebase use fireside-archive         # project id comes from .firebaserc
firebase emulators:start --only firestore,auth
```

If `firebase: command not found`: `npm i -g firebase-tools`. Deploys: see `firebase-deploy` skill.

## Pushing to GitHub

WSL git has **no stored credentials** (`~/.git-credentials` is 0 bytes), so `git push` from WSL dies
with `could not read Username for 'https://github.com': terminal prompts disabled`. The Windows Git
client is installed and its Credential Manager already holds the token — push through it:

```bash
cd /mnt/c/Users/Lenovo/Documents/Bahai/Fireside_Archive_Project
GIT_TERMINAL_PROMPT=0 "/mnt/c/Program Files/Git/cmd/git.exe" push -u origin <branch> < /dev/null
```

Both clients share `.git/config`, so verify afterwards with plain WSL `git branch -vv` and
`git ls-remote --heads origin`. `gh` is **not** installed; `firebase` is not on the Windows side —
keep deploys in WSL.

## Troubleshooting (each of these has actually happened)

| Symptom | Cause / fix |
|---|---|
| `Permission denied` renaming a directory | Windows handle open on it. Move the directory's **contents** out, then remove the empty dir; or close VS Code/dev server and retry |
| `mkdir: missing operand` / `invalid option` from a script | CRLF line endings — `sed -i 's/\r//' script.sh` before running |
| `$VAR` expands to nothing in a one-liner | Variable expansion is unreliable through the command wrapper; put the logic in a `.sh` file and run `bash file.sh` |
| Hundreds of modified files, no content change | `core.filemode` (see above) |
| `EADDRINUSE :3000` | another dev server is running — `npm run dev -- -p 3001` |
| Blank page, Firebase errors in console | `.env.local` missing/invalid, or server started before the file existed |
| `The query requires an index` | add it to `firestore.indexes.json`, deploy `--only firestore:indexes` |
| `Missing or insufficient permissions` | missing `match` block in `firestore.rules` |
| TS errors about `params` | Next 16: unwrap with `use(params)` — see `crud-page-builder` |

## Reporting results honestly

Only claim a check passed if you ran it and saw the output. `npm run dev` is long-running: start it
in the background with output redirected to a temp file and read that file, or treat
`npx tsc --noEmit` + `npm run build` as the correctness gate.

