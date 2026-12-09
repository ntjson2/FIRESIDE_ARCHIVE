---
name: crud-page-builder
description: Build admin CRUD screens (listing, create, edit, delete) for a Firestore collection using this project's guard, repository, factory, and Tailwind token patterns.
---

# CRUD Page Builder

Use when adding or standardising an admin screen under `src/app/admin/<collection>/`.

## Prerequisites

1. Type in `src/types/index.ts`
2. Factory in `src/factories/` registered in `src/factories/index.ts`
3. Repository + singleton in `src/repositories/` registered in `src/repositories/index.ts`
4. `match /<collection>/{id}` block in `firestore.rules`

If any is missing, run the `repository-factory-creator` skill first.

## File layout

```
src/app/admin/foo/page.tsx                 listing + search + delete
src/app/admin/foo/new/page.tsx             create form
src/app/admin/foo/[id]/edit/page.tsx       edit form
src/app/admin/foo/[id]/page.tsx            detail (optional, public views only)
src/app/admin/foo/[id]/layout.tsx          only if a static export needs it
```

## Listing page skeleton

```tsx
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Search, Edit, Trash2 } from 'lucide-react';
import { fooRepository } from '@/repositories';
import { Foo } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';

export default function AdminFooPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Foo[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (profile && profile.role !== 'Admin' && profile.role !== 'SuperAdmin') router.push('/');
  }, [profile, router]);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await fooRepository.findAll();
        setItems(data.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = items.filter(i =>
    !searchQuery || (i.name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Manage Foo</h1>
          <p className="text-muted-foreground">Create, edit, and organize content.</p>
        </div>
        <Link href="/admin/foo/new">
          <Button><Plus className="mr-2 h-4 w-4" />New</Button>
        </Link>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
               placeholder="Search..." className="pl-10" />
      </div>

      <div className="bg-card rounded-lg border border-border overflow-hidden">
        <table className="w-full">
          {/* thead with bg-muted/50, rows with border-t border-border hover:bg-muted/30 */}
        </table>
      </div>
    </div>
  );
}
```

## Delete

```tsx
const handleDelete = async (id: string, name: string) => {
  if (!confirm(`Delete "${name}"?`)) return;
  try {
    await fooRepository.delete(id);
    setItems(prev => prev.filter(i => i.id !== id));
  } catch (error) {
    console.error('Error deleting:', error);
    alert('Failed to delete');
  }
};
```

Deletes **throw** (unlike reads) — always wrap them.

## Create / edit form

```tsx
'use client';
import { use, useEffect, useState } from 'react';
import { FooFactory } from '@/factories';
import { fooRepository } from '@/repositories';

export default function EditFooPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);      // Next 16: params is a Promise
  // load → populate state → validate with factory → save → router.push('/admin/foo')
}
```

Form checklist: guard, loading state, saving state (`disabled` + label swap), required-field
validation surfaced to the user, `router.push` after success, `router.back()` on cancel.

## Don't forget

- Add the page to the admin dropdown in `src/components/Navbar.tsx`.
- Update `DOCS/SPEC.md` (§6 data model if new collection) and `AGENTS.md` §6.
- Verify as a non-admin: the guard must redirect to `/`.

## Reference implementations

`src/app/admin/snippets/**` (tags + references), `src/app/admin/deepenings/**` (parent select),
`src/app/admin/families/**` (simplest), `src/app/admin/references/**` (validation workflow).
