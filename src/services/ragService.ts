'use client';

import { RetrievalHit, RagAnswer, RagCitation, RagSettings } from '@/types';
import { snippetRepository, deepeningRepository } from '@/repositories';
import { loadRagSettings } from '@/lib/aiSettings';
import { postJson } from '@/lib/http';

interface EmbedResponse {
  ok: boolean;
  vectors: number[][];
  dim: number;
  model: string;
}

interface QdrantHit {
  id: string | number;
  score: number;
  payload: Record<string, unknown> | null;
}

interface SearchResponse {
  ok: boolean;
  hits: QdrantHit[];
}

interface ChatResponse {
  ok: boolean;
  content: string;
  model: string;
  provider: string;
}

export interface SearchOptions {
  settings?: RagSettings;
  /** 'public' restricts to public content (default: all — admin view). */
  visibility?: 'public' | 'all';
  topK?: number;
  threshold?: number;
}

const GROUNDING_SYSTEM_PROMPT = `You are a careful research assistant for a Bahá'í fireside archive.
Follow these rules strictly:
- Answer ONLY using the numbered SOURCES provided in the user message.
- Quote scripture and quoted material VERBATIM. Never paraphrase, modernise, or "improve" it.
- Cite sources inline as [1], [2], ... matching the SOURCES list.
- If the sources do not contain enough information, reply: "The archive does not contain enough information to answer this." Do not use outside knowledge.
- Never invent quotes, references, or content that is not in the sources.`;

function payloadToHit(payload: Record<string, unknown> | null, score: number): RetrievalHit | null {
  if (!payload) return null;
  const sourceId = typeof payload.sourceId === 'string' ? payload.sourceId : '';
  if (!sourceId) return null;
  const sourceType: RetrievalHit['sourceType'] = payload.sourceType === 'deepening' ? 'deepening' : 'snippet';
  return {
    sourceType,
    sourceId,
    firesideId: typeof payload.firesideId === 'string' ? payload.firesideId : undefined,
    parentSnippetId: typeof payload.parentSnippetId === 'string' ? payload.parentSnippetId : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    text: typeof payload.text === 'string' ? payload.text : '',
    score,
    scoreSemantic: score,
  };
}

/** Keyword-only fallback used when the embedding provider or Qdrant is unavailable. */
async function lexicalSearch(query: string, topK: number): Promise<RetrievalHit[]> {
  const tokens = query.toLowerCase().split(/\W+/).filter(t => t.length > 2);
  if (tokens.length === 0) return [];

  const [snippets, deepenings] = await Promise.all([
    snippetRepository.findAll(),
    deepeningRepository.findAll(),
  ]);

  const hits: RetrievalHit[] = [];
  const scoreOf = (hay: string): number => {
    let count = 0;
    for (const t of tokens) if (hay.includes(t)) count += 1;
    return count / tokens.length;
  };

  for (const s of snippets) {
    const score = scoreOf(`${s.name || ''} ${s.text || ''}`.toLowerCase());
    if (score > 0) {
      hits.push({
        sourceType: 'snippet',
        sourceId: s.id,
        firesideId: s.firesideId,
        name: s.name,
        text: s.text || '',
        score,
        scoreKeyword: score,
      });
    }
  }
  for (const d of deepenings) {
    const score = scoreOf(`${d.name || ''} ${d.text || ''}`.toLowerCase());
    if (score > 0) {
      hits.push({
        sourceType: 'deepening',
        sourceId: d.id,
        parentSnippetId: d.snippetId,
        name: d.name,
        text: d.text || '',
        score,
        scoreKeyword: score,
      });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, topK);
}

/** Semantic search via Ollama embeddings + Qdrant; falls back to keyword search on failure. */
export async function semanticSearch(query: string, opts: SearchOptions = {}): Promise<RetrievalHit[]> {
  const cfg = opts.settings || loadRagSettings();
  const topK = opts.topK ?? cfg.topK;
  const threshold = opts.threshold ?? cfg.scoreThreshold;

  try {
    const embed = await postJson<EmbedResponse>('/api/ai', {
      action: 'embed',
      texts: [query],
      config: { embedModel: cfg.embedModel, embedBaseUrl: cfg.embedBaseUrl },
    });
    const vector = embed.vectors[0];
    if (!vector || vector.length === 0) throw new Error('Empty query vector');

    const filter = opts.visibility === 'public'
      ? { must: [{ key: 'visibility', match: { value: 'public' } }] }
      : undefined;

    const search = await postJson<SearchResponse>('/api/qdrant', {
      action: 'search',
      vector,
      limit: topK,
      filter,
      config: { url: cfg.qdrantUrl, apiKey: cfg.qdrantApiKey, collection: cfg.qdrantCollection },
    });

    return search.hits
      .map(h => payloadToHit(h.payload, h.score))
      .filter((h): h is RetrievalHit => h !== null)
      .filter(h => h.score >= threshold);
  } catch {
    // Manual fallback path — the archive stays usable without AI/Qdrant.
    return lexicalSearch(query, topK);
  }
}

/** Grounded RAG answer: retrieve sources, then answer strictly from them with citations. */
export async function answer(query: string, opts: SearchOptions = {}): Promise<RagAnswer> {
  const cfg = opts.settings || loadRagSettings();
  const hits = await semanticSearch(query, opts);

  if (hits.length === 0) {
    return {
      answer: 'The archive does not contain enough information to answer this. Try rephrasing, lowering the score threshold, or reindexing the archive.',
      citations: [],
      model: cfg.chatModel,
      provider: cfg.chatProvider,
      grounded: false,
    };
  }

  const sources = hits
    .map((h, i) => `[${i + 1}] (${h.sourceType}: ${h.name || h.sourceId})\n${h.text}`)
    .join('\n\n---\n\n');

  const userPrompt = `SOURCES:\n${sources}\n\nQUESTION:\n${query}\n\nAnswer using only the sources above, quoting verbatim and citing [n].`;

  const citations: RagCitation[] = hits.map((h, i) => ({
    index: i + 1,
    sourceType: h.sourceType,
    sourceId: h.sourceId,
    firesideId: h.firesideId,
    name: h.name,
    text: h.text,
    score: h.score,
  }));

  try {
    const chat = await postJson<ChatResponse>('/api/ai', {
      action: 'chat',
      messages: [
        { role: 'system', content: GROUNDING_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      config: {
        chatProvider: cfg.chatProvider,
        chatModel: cfg.chatModel,
        chatBaseUrl: cfg.chatBaseUrl,
        temperature: cfg.temperature,
      },
    });

    return {
      answer: chat.content || 'No answer was returned by the model.',
      citations,
      model: chat.model,
      provider: chat.provider,
      grounded: true,
    };
  } catch (err) {
    return {
      answer: `Could not generate an answer: ${err instanceof Error ? err.message : String(err)}`,
      citations,
      model: cfg.chatModel,
      provider: cfg.chatProvider,
      grounded: false,
    };
  }
}

/** Health snapshot for the settings / RAG pages. */
export async function ragHealth(cfg?: RagSettings): Promise<{
  ai: { openrouterConfigured: boolean; chatModel: string; embedModel: string; embedBaseUrl: string };
  qdrant: { ok: boolean; url: string; collections?: string[] };
  count: number;
}> {
  const settings = cfg || loadRagSettings();
  const qdrantConfig = { url: settings.qdrantUrl, apiKey: settings.qdrantApiKey, collection: settings.qdrantCollection };

  const [ai, qdrant, countRes] = await Promise.all([
    postJson<{ openrouterConfigured: boolean; chatModel: string; embedModel: string; embedBaseUrl: string }>('/api/ai', { action: 'health' }),
    postJson<{ ok: boolean; url: string; collections?: string[] }>('/api/qdrant', { action: 'health', config: qdrantConfig }),
    postJson<{ count: number }>('/api/qdrant', { action: 'count', config: qdrantConfig }).catch(() => ({ count: 0 })),
  ]);

  return { ai, qdrant, count: countRes.count };
}
