'use client';

import { Snippet, Deepening, EmbeddingChunk, ReindexResult, RagSettings } from '@/types';
import { snippetRepository, deepeningRepository } from '@/repositories';
import { loadRagSettings } from '@/lib/aiSettings';
import { chunkText, contentHash, stripMarkdown } from '@/lib/vector';
import { postJson } from '@/lib/http';

interface EmbedResponse {
  ok: boolean;
  vectors: number[][];
  dim: number;
  model: string;
}

interface QdrantResponse {
  ok: boolean;
  indexed?: number;
}

/** Convert snippets + deepenings into embeddable chunks (snippets are already atomic). */
export function buildChunks(snippets: Snippet[], deepenings: Deepening[]): EmbeddingChunk[] {
  const chunks: EmbeddingChunk[] = [];
  const snippetById = new Map<string, Snippet>();
  for (const s of snippets) snippetById.set(s.id, s);

  for (const s of snippets) {
    const body = stripMarkdown(s.text || '');
    if (!body) continue;
    const text = s.name ? `${s.name}\n\n${body}` : body;
    chunks.push({
      sourceType: 'snippet',
      sourceId: s.id,
      firesideId: s.firesideId,
      name: s.name || 'Untitled snippet',
      tagIds: (s.tags || []).map(t => t.tagId),
      visibility: s.visibility === 'private' ? 'private' : 'public',
      chunkIndex: 0,
      text,
      contentHash: contentHash(text),
    });
  }

  for (const d of deepenings) {
    const parent = d.snippetId ? snippetById.get(d.snippetId) : undefined;
    const body = stripMarkdown(d.text || '');
    if (!body) continue;
    const parts = chunkText(body, { maxChars: 800, overlapChars: 120 });
    parts.forEach((part, idx) => {
      const text = d.name ? `${d.name}\n\n${part}` : part;
      chunks.push({
        sourceType: 'deepening',
        sourceId: d.id,
        firesideId: parent?.firesideId || '',
        parentSnippetId: d.snippetId,
        name: d.name || 'Untitled deepening',
        tagIds: (d.tags || []).map(t => t.tagId),
        visibility: parent?.visibility === 'private' ? 'private' : 'public',
        chunkIndex: idx,
        text,
        contentHash: contentHash(text),
      });
    });
  }

  return chunks;
}

const BATCH_SIZE = 16;

/**
 * Embed all snippets + deepenings and (re)build the Qdrant collection.
 * Recreates the collection so removed/renamed content does not linger.
 */
export async function reindexAll(
  settings?: RagSettings,
  onProgress?: (done: number, total: number, note: string) => void
): Promise<ReindexResult> {
  const cfg = settings || loadRagSettings();
  const [snippets, deepenings] = await Promise.all([
    snippetRepository.findAll(),
    deepeningRepository.findAll(),
  ]);

  const chunks = buildChunks(snippets, deepenings);
  if (chunks.length === 0) {
    return { snippets: snippets.length, deepenings: deepenings.length, chunks: 0, indexed: 0, skipped: 0 };
  }

  const qdrantConfig = { url: cfg.qdrantUrl, apiKey: cfg.qdrantApiKey, collection: cfg.qdrantCollection };
  const aiConfig = { embedModel: cfg.embedModel, embedBaseUrl: cfg.embedBaseUrl };

  let indexed = 0;
  let collectionReady = false;

  for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
    const batch = chunks.slice(start, start + BATCH_SIZE);

    const embedRes = await postJson<EmbedResponse>('/api/ai', {
      action: 'embed',
      texts: batch.map(c => c.text),
      config: aiConfig,
    });
    if (!embedRes.vectors || embedRes.vectors.length !== batch.length) {
      throw new Error('Embedding provider returned an unexpected vector count');
    }

    if (!collectionReady) {
      const dim = embedRes.dim || embedRes.vectors[0]?.length || cfg.embedDim;
      await postJson<QdrantResponse>('/api/qdrant', {
        action: 'recreate',
        dim,
        config: qdrantConfig,
      });
      collectionReady = true;
    }

    const points = batch.map((c, i) => ({
      id: crypto.randomUUID(),
      vector: embedRes.vectors[i],
      payload: { ...c, embedModel: embedRes.model },
    }));

    await postJson<QdrantResponse>('/api/qdrant', {
      action: 'upsert',
      points,
      config: qdrantConfig,
    });

    indexed += batch.length;
    onProgress?.(indexed, chunks.length, `Indexed ${indexed}/${chunks.length} chunks`);
  }

  return {
    snippets: snippets.length,
    deepenings: deepenings.length,
    chunks: chunks.length,
    indexed,
    skipped: chunks.length - indexed,
  };
}
