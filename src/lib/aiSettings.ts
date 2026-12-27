'use client';

import { RagSettings } from '@/types';

const STORAGE_KEY = 'fireside-rag-settings';

const OLLAMA_BASE = process.env.NEXT_PUBLIC_OLLAMA_BASE_URL || 'http://localhost:11434';

/** Defaults match the project's approved open-source stack: Qdrant + Ollama embeddings + OpenRouter chat. */
export const DEFAULT_RAG_SETTINGS: RagSettings = {
  chatProvider: 'openrouter',
  chatModel: process.env.NEXT_PUBLIC_OPENROUTER_MODEL || 'deepseek/deepseek-v4.1-flash',
  chatBaseUrl: 'https://openrouter.ai/api/v1',
  visionModel: process.env.NEXT_PUBLIC_OPENROUTER_VISION_MODEL || 'qwen/qwen2.5-vl-32b-instruct',
  visionBaseUrl: 'https://openrouter.ai/api/v1',
  monitorModel: process.env.NEXT_PUBLIC_OPENROUTER_MONITOR_MODEL || 'deepseek/deepseek-v4.1-flash',
  temperature: 0.1,
  embedProvider: 'ollama',
  embedModel: process.env.NEXT_PUBLIC_OLLAMA_EMBED_MODEL || 'nomic-embed-text',
  embedBaseUrl: OLLAMA_BASE,
  embedDim: 768,
  qdrantUrl: process.env.NEXT_PUBLIC_QDRANT_URL || 'http://localhost:6333',
  qdrantCollection: 'fireside_chunks',
  qdrantApiKey: '',
  topK: 8,
  scoreThreshold: 0.35,
};

/** Load settings from the browser (merged over defaults so new fields appear automatically). */
export function loadRagSettings(): RagSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_RAG_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RAG_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<RagSettings>;
    return { ...DEFAULT_RAG_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_RAG_SETTINGS };
  }
}

/** Persist settings to the browser. */
export function saveRagSettings(settings: RagSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota / privacy-mode failures
  }
}

/** Reset to defaults. */
export function resetRagSettings(): RagSettings {
  const defaults = { ...DEFAULT_RAG_SETTINGS };
  saveRagSettings(defaults);
  return defaults;
}
