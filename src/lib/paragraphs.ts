/**
 * Paragraph grouping for PDF text items (client-side, pure).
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
  | { kind: 'nth'; n: number };

export interface ParagraphLine {
  text: string;
  y: number;
  fontSize?: number;
}

/** Parse a free-text hint ("first paragraph", "last paragraph", "paragraph 3") into a selector. */
export function parseParagraphSelector(hint?: string | null): ParagraphSelector | null {
  if (!hint) return null;
  const h = hint.toLowerCase();
  if (/\b(last|final)\b/.test(h)) return { kind: 'last' };
  if (/\bfirst\b/.test(h)) return { kind: 'first' };
  const m = h.match(/paragraph\s*(\d+)/);
  if (m) return { kind: 'nth', n: parseInt(m[1], 10) };
  return null;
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

/** Resolve a selector to a 0-based paragraph index within `count` paragraphs (clamped). */
export function resolveParagraphIndex(selector: ParagraphSelector, count: number): number {
  if (count <= 0) return -1;
  if (selector.kind === 'first') return 0;
  if (selector.kind === 'last') return count - 1;
  return Math.min(Math.max(selector.n - 1, 0), count - 1);
}
