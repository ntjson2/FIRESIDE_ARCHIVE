/**
 * Minimal Qdrant REST client (open-source vector database) used by the
 * /api/qdrant route handler. No SDK dependency — plain fetch against the
 * Qdrant HTTP API (default http://localhost:6333).
 */

export interface QdrantConfig {
  url?: string;
  apiKey?: string;
  collection?: string;
}

export interface QdrantPoint {
  id: string;
  vector: number[];
  payload: Record<string, unknown>;
}

export interface QdrantFilter {
  must?: { key: string; match: { value: string | number | boolean } }[];
}

export interface QdrantHit {
  id: string | number;
  score: number;
  payload: Record<string, unknown> | null;
}

const DEFAULT_URL = 'http://localhost:6333';
const DEFAULT_COLLECTION = 'fireside_chunks';

function resolve(cfg: QdrantConfig) {
  const url = (cfg.url || process.env.QDRANT_URL || DEFAULT_URL).replace(/\/$/, '');
  const apiKey = (cfg.apiKey ?? process.env.QDRANT_API_KEY ?? '').trim();
  const collection = cfg.collection || process.env.QDRANT_COLLECTION || DEFAULT_COLLECTION;
  return { url, apiKey, collection };
}

async function qdrantFetch(
  cfg: QdrantConfig,
  method: string,
  path: string,
  body?: unknown
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const { url, apiKey } = resolve(cfg);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers['api-key'] = apiKey;

  const res = await fetch(`${url}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

export async function qdrantHealth(cfg: QdrantConfig = {}): Promise<{ ok: boolean; url: string; collections?: string[] }> {
  const { url } = resolve(cfg);
  try {
    const res = await qdrantFetch(cfg, 'GET', '/collections');
    if (!res.ok) return { ok: false, url };
    const data = res.data as { result?: { collections?: { name: string }[] } } | null;
    const collections = (data?.result?.collections || []).map(c => c.name);
    return { ok: true, url, collections };
  } catch {
    return { ok: false, url };
  }
}

export async function ensureCollection(dim: number, cfg: QdrantConfig = {}): Promise<{ created: boolean; collection: string; dim: number }> {
  const { collection } = resolve(cfg);
  const existing = await qdrantFetch(cfg, 'GET', `/collections/${encodeURIComponent(collection)}`);
  if (existing.ok) return { created: false, collection, dim };

  const created = await qdrantFetch(cfg, 'PUT', `/collections/${encodeURIComponent(collection)}`, {
    vectors: { size: dim, distance: 'Cosine' },
  });
  if (!created.ok) {
    throw new Error(`Qdrant create collection failed (${created.status}): ${JSON.stringify(created.data)}`);
  }
  return { created: true, collection, dim };
}

export async function recreateCollection(
  dim: number,
  cfg: QdrantConfig = {}
): Promise<{ collection: string; dim: number }> {
  const { collection } = resolve(cfg);
  await qdrantFetch(cfg, 'DELETE', `/collections/${encodeURIComponent(collection)}`);
  const created = await qdrantFetch(cfg, 'PUT', `/collections/${encodeURIComponent(collection)}`, {
    vectors: { size: dim, distance: 'Cosine' },
  });
  if (!created.ok) {
    throw new Error(`Qdrant recreate collection failed (${created.status}): ${JSON.stringify(created.data)}`);
  }
  return { collection, dim };
}

export async function upsertPoints(points: QdrantPoint[], cfg: QdrantConfig = {}): Promise<number> {
  if (points.length === 0) return 0;
  const { collection } = resolve(cfg);
  const res = await qdrantFetch(
    cfg,
    'PUT',
    `/collections/${encodeURIComponent(collection)}/points?wait=true`,
    { points }
  );
  if (!res.ok) {
    throw new Error(`Qdrant upsert failed (${res.status}): ${JSON.stringify(res.data)}`);
  }
  return points.length;
}

export async function deleteBySource(
  sourceType: string,
  sourceId: string,
  cfg: QdrantConfig = {}
): Promise<void> {
  const { collection } = resolve(cfg);
  const filter: QdrantFilter = {
    must: [
      { key: 'sourceType', match: { value: sourceType } },
      { key: 'sourceId', match: { value: sourceId } },
    ],
  };
  const res = await qdrantFetch(
    cfg,
    'POST',
    `/collections/${encodeURIComponent(collection)}/points/delete?wait=true`,
    { filter }
  );
  if (!res.ok) {
    throw new Error(`Qdrant delete failed (${res.status}): ${JSON.stringify(res.data)}`);
  }
}

export async function searchPoints(
  vector: number[],
  limit: number,
  filter: QdrantFilter | undefined,
  cfg: QdrantConfig = {}
): Promise<QdrantHit[]> {
  const { collection } = resolve(cfg);
  const body: Record<string, unknown> = {
    vector,
    limit,
    with_payload: true,
    filter,
  };

  // /points/search is the stable 1.x endpoint; fall back to /points/query if absent.
  let res = await qdrantFetch(
    cfg,
    'POST',
    `/collections/${encodeURIComponent(collection)}/points/search`,
    body
  );
  if (res.status === 404) {
    res = await qdrantFetch(
      cfg,
      'POST',
      `/collections/${encodeURIComponent(collection)}/points/query`,
      { query: vector, limit, with_payload: true, filter }
    );
  }
  if (!res.ok) {
    throw new Error(`Qdrant search failed (${res.status}): ${JSON.stringify(res.data)}`);
  }

  const data = res.data as {
    result?: QdrantHit[] | { points?: QdrantHit[] };
  } | null;
  const rawResult = data?.result;
  if (Array.isArray(rawResult)) return rawResult;
  if (rawResult && Array.isArray(rawResult.points)) return rawResult.points;
  return [];
}

export async function collectionCount(cfg: QdrantConfig = {}): Promise<number> {
  const { collection } = resolve(cfg);
  try {
    const res = await qdrantFetch(cfg, 'GET', `/collections/${encodeURIComponent(collection)}`);
    if (!res.ok) return 0;
    const data = res.data as { result?: { points_count?: number } } | null;
    return data?.result?.points_count ?? 0;
  } catch {
    return 0;
  }
}
