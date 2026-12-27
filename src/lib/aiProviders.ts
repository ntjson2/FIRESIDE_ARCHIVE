/**
 * Server-side AI provider calls used by the /api/ai route handler.
 * Secrets (OPENROUTER_API_KEY) stay on the server and never reach the browser.
 *
 * Chat:    OpenRouter (default model deepseek/deepseek-v4.1-flash) → Ollama fallback
 * Embed:   Ollama (open-source embedding model, default nomic-embed-text)
 */

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface ServerAIConfig {
  chatProvider?: string;
  chatModel?: string;
  chatBaseUrl?: string;
  temperature?: number;
  maxTokens?: number;
  embedModel?: string;
  embedBaseUrl?: string;
}

const DEFAULT_OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
const DEFAULT_CHAT_MODEL = 'deepseek/deepseek-v4.1-flash';
const DEFAULT_OLLAMA_BASE = 'http://localhost:11434';
const DEFAULT_EMBED_MODEL = 'nomic-embed-text';

function env(key: string): string {
  return (process.env[key] || '').trim();
}

export function serverHealth() {
  const openrouterKey = env('OPENROUTER_API_KEY');
  const ollamaBase = env('OLLAMA_BASE_URL') || env('NEXT_PUBLIC_OLLAMA_BASE_URL') || DEFAULT_OLLAMA_BASE;
  return {
    openrouterConfigured: openrouterKey.length > 0,
    chatModel: env('OPENROUTER_MODEL') || DEFAULT_CHAT_MODEL,
    chatBaseUrl: env('OPENROUTER_BASE_URL') || DEFAULT_OPENROUTER_BASE,
    embedModel: env('OLLAMA_EMBED_MODEL') || DEFAULT_EMBED_MODEL,
    embedBaseUrl: ollamaBase,
  };
}

// ─── Embeddings (Ollama) ─────────────────────────────────────────────────────

export async function embedTexts(texts: string[], cfg: ServerAIConfig = {}): Promise<{
  vectors: number[][];
  model: string;
}> {
  if (texts.length === 0) return { vectors: [], model: cfg.embedModel || DEFAULT_EMBED_MODEL };

  const base = (cfg.embedBaseUrl || env('OLLAMA_BASE_URL') || env('NEXT_PUBLIC_OLLAMA_BASE_URL') || DEFAULT_OLLAMA_BASE).replace(/\/$/, '');
  const model = cfg.embedModel || env('OLLAMA_EMBED_MODEL') || DEFAULT_EMBED_MODEL;

  // Prefer the batch endpoint (/api/embed). Fall back to the legacy one-by-one endpoint.
  try {
    const res = await fetch(`${base}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: texts }),
    });
    if (res.ok) {
      const data = (await res.json()) as { embeddings?: number[][] };
      if (data.embeddings && data.embeddings.length === texts.length) {
        return { vectors: data.embeddings, model };
      }
    }
  } catch {
    // fall through to legacy endpoint
  }

  const vectors: number[][] = [];
  for (const prompt of texts) {
    const res = await fetch(`${base}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt }),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Ollama embeddings error ${res.status}: ${detail}`);
    }
    const data = (await res.json()) as { embedding?: number[] };
    if (!data.embedding) throw new Error('Ollama embeddings returned no vector');
    vectors.push(data.embedding);
  }
  return { vectors, model };
}

// ─── Chat (OpenRouter → Ollama) ──────────────────────────────────────────────

interface OpenRouterResponse {
  choices?: { message?: { content?: string } }[];
  model?: string;
}

export async function chatCompletion(
  messages: ChatMessage[],
  cfg: ServerAIConfig = {}
): Promise<{ content: string; model: string; provider: string }> {
  const provider = cfg.chatProvider || 'openrouter';
  const temperature = typeof cfg.temperature === 'number' ? cfg.temperature : 0.1;

  if (provider !== 'ollama') {
    const key = env('OPENROUTER_API_KEY');
    if (key) {
      try {
        const base = (cfg.chatBaseUrl || env('OPENROUTER_BASE_URL') || DEFAULT_OPENROUTER_BASE).replace(/\/$/, '');
        const model = cfg.chatModel || env('OPENROUTER_MODEL') || DEFAULT_CHAT_MODEL;
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${key}`,
            'HTTP-Referer': 'https://fireside-archive.local',
            'X-Title': 'Fireside Archive',
          },
          body: JSON.stringify({ model, messages, temperature, max_tokens: cfg.maxTokens ?? 2048 }),
        });
        if (res.ok) {
          const data = (await res.json()) as OpenRouterResponse;
          const content = data.choices?.[0]?.message?.content;
          if (content) return { content, model: data.model || model, provider: 'openrouter' };
        }
      } catch {
        // fall through to Ollama
      }
    }
  }

  // Vision/multimodal messages require OpenRouter — Ollama fallback is text-only.
  const hasImages = messages.some(m => Array.isArray(m.content));
  if (hasImages) {
    throw new Error('Vision (image) messages require OpenRouter with OPENROUTER_API_KEY configured');
  }

  // Ollama fallback (local, open-source)
  const base = (env('OLLAMA_BASE_URL') || env('NEXT_PUBLIC_OLLAMA_BASE_URL') || DEFAULT_OLLAMA_BASE).replace(/\/$/, '');
  const model = env('NEXT_PUBLIC_OLLAMA_MODEL') || env('OLLAMA_MODEL') || 'llama3';
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: false, options: { temperature } }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Ollama chat error ${res.status}: ${detail}`);
  }
  const data = (await res.json()) as { message?: { content?: string }; model?: string };
  return { content: data.message?.content || '', model: data.model || model, provider: 'ollama' };
}
