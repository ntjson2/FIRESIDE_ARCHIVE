import { NextRequest, NextResponse } from 'next/server';
import {
  qdrantHealth,
  ensureCollection,
  recreateCollection,
  upsertPoints,
  deleteBySource,
  searchPoints,
  collectionCount,
  type QdrantConfig,
  type QdrantFilter,
  type QdrantPoint,
} from '@/lib/qdrantClient';

export const runtime = 'nodejs';

interface QdrantRequestBody {
  action: 'health' | 'ensure' | 'recreate' | 'upsert' | 'delete' | 'search' | 'count';
  dim?: number;
  points?: QdrantPoint[];
  sourceType?: string;
  sourceId?: string;
  vector?: number[];
  limit?: number;
  filter?: QdrantFilter;
  config?: QdrantConfig;
}

export async function POST(req: NextRequest) {
  let body: QdrantRequestBody;
  try {
    body = (await req.json()) as QdrantRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const cfg = body.config || {};

  try {
    switch (body.action) {
      case 'health':
        return NextResponse.json(await qdrantHealth(cfg));

      case 'ensure': {
        const dim = body.dim || 768;
        return NextResponse.json({ ok: true, ...(await ensureCollection(dim, cfg)) });
      }

      case 'recreate': {
        const dim = body.dim || 768;
        return NextResponse.json({ ok: true, ...(await recreateCollection(dim, cfg)) });
      }

      case 'upsert': {
        const points = body.points || [];
        const indexed = await upsertPoints(points, cfg);
        return NextResponse.json({ ok: true, indexed });
      }

      case 'delete': {
        if (!body.sourceType || !body.sourceId) {
          return NextResponse.json({ error: 'sourceType and sourceId required' }, { status: 400 });
        }
        await deleteBySource(body.sourceType, body.sourceId, cfg);
        return NextResponse.json({ ok: true });
      }

      case 'search': {
        if (!body.vector || body.vector.length === 0) {
          return NextResponse.json({ error: 'vector required' }, { status: 400 });
        }
        const hits = await searchPoints(body.vector, body.limit || 8, body.filter, cfg);
        return NextResponse.json({ ok: true, hits });
      }

      case 'count':
        return NextResponse.json({ ok: true, count: await collectionCount(cfg) });

      default:
        return NextResponse.json({ error: `Unknown action: ${String(body.action)}` }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
