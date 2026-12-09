---
name: tag-management
description: Work with the normalized tag system — global tag registry, snippet/deepening associations (tagId + weight 1-100 + distance 1-10), usage counters, autocomplete, and cleanup.
---

# Tag Management

## Model

```ts
interface TagEntity extends BaseEntity {
  name: string;      // unique, human-typed
  count: number;     // usage counter, maintained on attach/detach
  mediaIds?: string[];
}

interface SnippetTag {
  tagId: string;     // reference into the `tag` collection
  weight: number;    // 1-100  importance
  distance: number;  // 1-10   degrees of separation
}
```

Snippets **and** deepenings both carry `tags: SnippetTag[]`. There is no join collection.

## Repository API (`@/repositories`)

```ts
import { tagRepository } from '@/repositories';

const tag = await tagRepository.findByName('Shiloh');   // TagEntity | null
await tagRepository.incrementCount(tag.id);             // on attach
await tagRepository.decrementCount(tag.id);             // on detach
const all = await tagRepository.findAll();
```

`incrementCount`/`decrementCount` exist only on `TagRepository` (not `BaseRepository`).

## Resolve-or-create on save (the established pattern)

Forms collect tag names in local state and assign placeholder ids prefixed **`temp_`**; the names are
kept in a `tempTagNames` map (`{ [tempId]: name }`). On submit, placeholders are resolved to real ids.
This is exactly what `src/app/admin/snippets/new/page.tsx` and
`src/app/admin/deepenings/new/page.tsx` do:

```ts
const processedTags: SnippetTag[] = [];

for (const tag of tags) {
  if (tag.tagId.startsWith('temp_')) {
    const tagName = tempTagNames[tag.tagId];
    let resolved = await tagRepository.findByName(tagName);

    if (!resolved) {
      const createdId = await tagRepository.save({ name: tagName, count: 0, mediaIds: [] });
      resolved = await tagRepository.findById(createdId);
    }

    if (resolved) {
      processedTags.push({ tagId: resolved.id, weight: tag.weight, distance: tag.distance });
      await tagRepository.incrementCount(resolved.id);
    }
  } else {
    processedTags.push(tag);
    await tagRepository.incrementCount(tag.tagId);
  }
}
```

On **update**, diff old vs new associations and adjust counters only for real adds/removes.

## Autocomplete field

Use a native `datalist` — no combobox dependency is installed:

```tsx
<Input list="tag-list" value={tagName} onChange={e => setTagName(e.target.value)} />
<datalist id="tag-list">
  {allTags.map(t => <option key={t.id} value={t.name} />)}
</datalist>
```

Show selected tags as chips: `bg-secondary/20`, with `w:{weight} d:{distance}` and a remove `✕`.

## Maintenance utilities (`/admin/tags`)

- **Recalculate counts**: `findAll` snippets, tally `tags[].tagId`, then `update(tag.id, { count })`
  where it differs.
- **Prune orphans**: delete tags with `count === 0` (confirm first — a tag may be intentionally new).

## Pitfalls

- Never store tag *names* on snippets; always `tagId` (renames then stay cheap).
- Old documents may have `tags: undefined` — always `(snippet.tags ?? [])`.
- Deleting a tag does not clean references; decrement or prune associations first.
- Counters drift if you write `tags` directly with `repo.update` and skip increment/decrement.
