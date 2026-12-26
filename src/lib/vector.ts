/**
 * Pure vector / chunking helpers shared by client and server.
 * No React, no Firebase, no browser-only globals.
 */

/** FNV-1a 32-bit hash rendered as 8 hex chars — used to detect unchanged content. */
export function contentHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Cosine similarity between two equal-length vectors. Returns 0 on mismatch. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/** Light Markdown strip so embeddings focus on prose, not syntax. */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ChunkOptions {
  /** Target maximum characters per chunk. */
  maxChars?: number;
  /** Characters of trailing overlap carried into the next chunk. */
  overlapChars?: number;
}

/**
 * Split prose into overlapping chunks on paragraph boundaries.
 * Inputs shorter than `maxChars` are returned as a single chunk.
 */
export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const maxChars = opts.maxChars ?? 800;
  const overlapChars = Math.min(opts.overlapChars ?? 120, Math.floor(maxChars / 2));

  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let buf = '';

  const flush = () => {
    const trimmed = buf.trim();
    if (trimmed) chunks.push(trimmed);
    buf = overlapChars > 0 ? trimmed.slice(-overlapChars) : '';
  };

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      // Hard-split an oversized paragraph.
      if (buf.trim()) flush();
      let start = 0;
      while (start < para.length) {
        const slice = para.slice(start, start + maxChars).trim();
        if (slice) chunks.push(slice);
        start += maxChars - overlapChars;
        if (maxChars - overlapChars <= 0) break;
      }
      buf = '';
      continue;
    }
    const candidate = buf ? `${buf}\n\n${para}` : para;
    if (candidate.length > maxChars) {
      flush();
      buf = buf ? `${buf}\n\n${para}` : para;
    } else {
      buf = candidate;
    }
  }
  const tail = buf.trim();
  if (tail && !chunks.includes(tail)) chunks.push(tail);
  return chunks;
}
