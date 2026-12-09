# Agent Skills Index

Skills are step-by-step procedures with real code from this repo. Load the matching one **before**
writing the feature, not after.

Location: `.agents/skills/<name>/SKILL.md` (YAML frontmatter with `name` + `description`).

| Skill | Load when |
|---|---|
| `local-environ` | starting a session; any command/environment failure; before claiming a check passed |
| `crud-page-builder` | adding or standardising an admin CRUD screen |
| `repository-factory-creator` | adding a new Firestore-backed entity (type → factory → repo → rules → index) |
| `tag-management` | anything touching tags, tag counts, autocomplete, tag cleanup |
| `firebase-operations` | rules, indexes, auth/roles, batch/transaction work, permission errors |
| `fireside-integration-pipeline` | the guide-driven PDF import at `/admin/fireside-integration` |
| `reference-citations` | references, citation formats, validation, parallel-reference lookup, AI providers |
| `firebase-deploy` | building and shipping to Firebase Hosting / rules / indexes |

## Adding a skill

1. Create `.agents/skills/<kebab-name>/SKILL.md`
2. Frontmatter:

```yaml
---
name: kebab-name
description: One sentence describing exactly when to use this skill.
---
```

3. Body: prerequisites → procedure (with real file paths and snippets from this repo) → pitfalls →
   verification checklist. No placeholders, no invented APIs.
4. Add a row to the table above.

## Precedence

`.clinerules/**` (normative rules) > `AGENTS.md` (long-form guide) > `DOCS/SPEC.md` (design intent).
If a skill contradicts `.clinerules`, the rule wins — and the skill should be fixed.

`/.github/skills/` no longer exists: these eight skills are the single source of truth. GitHub
Copilot Chat reads the same files through `.github/copilot-instructions.md`.
