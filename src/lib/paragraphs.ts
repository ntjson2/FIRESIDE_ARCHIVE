/**
 * Paragraph grouping + guide anchor parsing (client-side, pure).
 *
 * The PDF parser yields line-level text items with a `y` baseline (higher = earlier
 * on the page). We recover paragraphs by splitting where the vertical gap between
 * consecutive lines is noticeably larger than a normal line's font size.
 *
 * The heuristic is deliberately biased toward *fewer* breaks: merging two real
 * paragraphs into one is safe (whole-page fallback, no text lost), whereas
 * over-splitting would drop content when a hint selects the "first"/"last"
 * paragraph. Font-based threshold (×2.0) errs on the side of one paragraph.
 */

export type ParagraphSelector =
  | { kind: 'first' }
  | { kind: 'last' }
  | { kind: 'nth'; n: number }
  | { kind: 'quote'; text: string }
  | { kind: 'image'; ordinal?: number };

export type BoundaryPlace = 'after' | 'before';

export interface Anchor {
  kind: 'paragraph' | 'image' | 'unknown';
  selector?: ParagraphSelector;
  /** Used when a quote selector cannot be located on the page. */
  fallback?: ParagraphSelector;
  /** 'auto' → start means 'before' (beginning of X), end means 'after' (end of X). */
  place: BoundaryPlace | 'auto';
}

export interface ParagraphLine {
  text: string;
  y: number;
  fontSize?: number;
}

const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8,
  ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14,
  fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19,
  twentieth: 20,
};

function extractQuoted(text: string): string | null {
  const m = text.match(/["\u201c]([^"\u201d]+)["\u201d]/);
  const val = m ? m[1].trim() : '';
  return val || null;
}

function ordinalSelector(lower: string): ParagraphSelector | null {
  if (/\b(last|final)\b/.test(lower)) return { kind: 'last' };
  for (const [word, n] of Object.entries(ORDINAL_WORDS)) {
    if (new RegExp('\\b' + word + '\\b').test(lower)) return { kind: 'nth', n };
  }
  const m = lower.match(/paragraph\s*(\d+)/);
  if (m) return { kind: 'nth', n: parseInt(m[1], 10) };
  return null;
}

/**
 * Parse a free-text boundary descriptor (e.g. "At the end of first paragraph",
 * "After first image", 'At the end of the fifth paragraph "world will belong to it."')
 * into an Anchor.
 */
export function parseAnchor(detail?: string | null): Anchor | null {
  if (!detail) return null;
  const text = detail.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  let place: BoundaryPlace | 'auto' = 'auto';
  if (/\b(before|beginning|start of|top of)\b/.test(lower)) place = 'before';
  else if (/\b(after|end of|following|bottom of)\b/.test(lower)) place = 'after';

  if (/\bimage\b/.test(lower)) return { kind: 'image', selector: { kind: 'image' }, place };

  const quote = extractQuoted(text);
  const ordinal = ordinalSelector(lower);
  const mentionsParagraph = /\bparagraph\b/.test(lower);

  if (mentionsParagraph || ordinal) {
    if (quote) {
      return {
        kind: 'paragraph',
        selector: { kind: 'quote', text: quote },
        fallback: ordinal || undefined,
        place,
      };
    }
    if (ordinal) return { kind: 'paragraph', selector: ordinal, place };
  }
  return { kind: 'unknown', place };
}

/** Group a single page's lines into paragraphs (top → bottom). */
export function groupParagraphs<T extends ParagraphLine>(items: T[]): T[][] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => b.y - a.y);

  const fontSizes = sorted.map(i => i.fontSize || 0).filter(v => v > 0);
  const avgFont = fontSizes.length > 0
    ? Math.round(fontSizes.reduce((a, b) => a + b, 0) / fontSizes.length)
    : 12;
  const threshold = Math.max(avgFont * 2.0, 1);

  const paragraphs: T[][] = [];
  let current: T[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i - 1].y - sorted[i].y;
    if (gap > threshold) {
      paragraphs.push(current);
      current = [];
    }
    current.push(sorted[i]);
  }
  if (current.length > 0) paragraphs.push(current);
  return paragraphs;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Resolve a paragraph selector (first/last/Nth/quote) to a 0-based paragraph index. */
export function resolveSelectorIndex<T extends ParagraphLine>(
  selector: ParagraphSelector,
  paragraphs: T[][]
): number {
  if (paragraphs.length === 0) return -1;
  if (selector.kind === 'image') return -1; // image anchors resolve against vision blocks, not text paragraphs
  if (selector.kind === 'first') return 0;
  if (selector.kind === 'last') return paragraphs.length - 1;
  if (selector.kind === 'nth') {
    return Math.min(Math.max(selector.n - 1, 0), paragraphs.length - 1);
  }
  const needle = normalize(selector.text);
  if (!needle) return -1;
  for (let i = 0; i < paragraphs.length; i++) {
    const hay = normalize(paragraphs[i].map(l => l.text).join(' '));
    if (hay.includes(needle)) return i;
  }
  return -1;
}

/** Resolve a boundary (selector + optional quote fallback) to a paragraph index. */
export function resolveBoundaryIndex<T extends ParagraphLine>(
  boundary: { selector: ParagraphSelector; fallback?: ParagraphSelector },
  paragraphs: T[][]
): number {
  const primary = resolveSelectorIndex(boundary.selector, paragraphs);
  if (primary >= 0) return primary;
  if (boundary.fallback) return resolveSelectorIndex(boundary.fallback, paragraphs);
  return -1;
}
