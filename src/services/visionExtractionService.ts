'use client';

import {
  MonitorIssue,
  RagSettings,
  VisionBlock,
  VisionBlockType,
  VisionPageAnalysis,
} from '@/types';
import type { ChatMessage } from '@/lib/aiProviders';
import { loadRagSettings } from '@/lib/aiSettings';
import { postJson } from '@/lib/http';
import { pdfParserService } from '@/services/pdfParserService';

const VISION_RENDER_SCALE = 2;
const VISION_MAX_DIM = 1400;

interface ChatResp {
  ok: boolean;
  content: string;
  model: string;
  provider: string;
}

const ANALYST_SYSTEM_PROMPT = `You are an expert archivist reading a scanned page from an old newspaper-style Bahá'í fireside document. Convert the page image into a structured JSON description. Rules:
- Transcribe text VERBATIM (old spelling/punctuation preserved); never modernise or paraphrase.
- Mark unreadable words/areas as [illegible] — never guess or invent words.
- Return blocks in reading order (columns: read each column top-to-bottom, columns left-to-right). Give integer order 1..N.
- type: "paragraph" (body text), "heading", "caption" (image caption), "image" (photo/drawing), "arrow" (hand-drawn arrow), "handwriting" (handwritten note), "unknown".
- bbox: normalized [x1,y1,x2,y2] in 0-1000, top-left origin.
- For "image": rotation 0/90/180/270 if sideways; description (short alt-text, NOT scripture); captionFor = id of its caption block if present.
- For "caption": captionFor = id of the image it describes.
- For "arrow": arrowTo = id of the block the arrow points to, or "uncertain".
- flags may include: "smudge","warp","spot","stain","handwriting","cut-off","low-confidence","caption-uncertain".
- confidence: 0-1 for transcription/bbox accuracy.
Return ONLY JSON:
{"columns":N,"blocks":[{"id":"b1","type":"paragraph","bbox":[x1,y1,x2,y2],"order":1,"text":"...","confidence":0.9,"flags":[]}],"flags":[]}`;

const ANALYST_USER_PROMPT = 'Analyse this scanned page image and return the JSON only.';

const MONITOR_SYSTEM_PROMPT = `You are a meticulous reviewer of machine-extracted page data. You receive JSON describing a scanned page (blocks in reading order with types, bboxes, text, arrows, captions, confidence, flags). Report problems as JSON. Check:
- "arrow-ambiguous": arrow without a valid arrowTo target, or pointing to a missing block id
- "caption-orphan": caption not linked, or linked to a missing image
- "reading-order": order values with gaps, duplicates or non-monotonic sequence
- "verify-text": text containing [illegible] or suspicious invented/reconstructed wording
- "needs-review": low confidence or smudge/warp/spot/stain flags
Return ONLY JSON: {"issues":[{"blockId":"b1","type":"...","severity":"warning","note":"..."}]}`;

function cleanJson(text: string): string {
  let t = text.trim();
  if (t.startsWith('```')) t = t.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim();
  const s = t.indexOf('{');
  const e = t.lastIndexOf('}');
  if (s >= 0 && e > s) t = t.slice(s, e + 1);
  return t;
}

function numOr(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

const ALLOWED_TYPES: VisionBlockType[] = ['paragraph', 'heading', 'caption', 'image', 'arrow', 'handwriting', 'unknown'];

function normBbox(v: unknown): [number, number, number, number] {
  if (!Array.isArray(v) || v.length !== 4) return [0, 0, 1000, 1000];
  const raw = v.map(n => numOr(n, 0));
  const scale = Math.max(...raw) <= 1 ? 1000 : 1;
  let [x1, y1, x2, y2] = raw.map(n => Math.max(0, Math.min(1000, Math.round(n * scale))));
  if (x1 > x2) [x1, x2] = [x2, x1];
  if (y1 > y2) [y1, y2] = [y2, y1];
  if (x2 - x1 < 2) x2 = Math.min(1000, x1 + 2);
  if (y2 - y1 < 2) y2 = Math.min(1000, y1 + 2);
  return [x1, y1, x2, y2];
}

function normalizeAnalysis(raw: Record<string, unknown>, pageNumber: number, model?: string): VisionPageAnalysis {
  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  const blocks: VisionBlock[] = rawBlocks.map((rb, i) => {
    const b = (rb && typeof rb === 'object' ? rb : {}) as Record<string, unknown>;
    const type = typeof b.type === 'string' && (ALLOWED_TYPES as string[]).includes(b.type)
      ? (b.type as VisionBlockType)
      : 'unknown';
    const rot = numOr(b.rotation, 0);
    const rotation = (rot === 90 || rot === 180 || rot === 270 ? rot : 0) as 0 | 90 | 180 | 270;
    return {
      id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `b${i + 1}`,
      type,
      bbox: normBbox(b.bbox),
      rotation,
      text: typeof b.text === 'string' ? b.text : undefined,
      description: typeof b.description === 'string' ? b.description : undefined,
      captionFor: typeof b.captionFor === 'string' ? b.captionFor : undefined,
      arrowTo: typeof b.arrowTo === 'string' ? b.arrowTo : undefined,
      order: Math.round(numOr(b.order, i + 1)),
      confidence: typeof b.confidence === 'number' ? b.confidence : undefined,
      flags: Array.isArray(b.flags) ? b.flags.filter((f): f is string => typeof f === 'string') : [],
    };
  });
  blocks.sort((a, b) => a.order - b.order);
  return {
    pageNumber,
    columns: typeof raw.columns === 'number' ? raw.columns : undefined,
    blocks,
    flags: Array.isArray(raw.flags) ? raw.flags.filter((f): f is string => typeof f === 'string') : [],
    model,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load page image'));
    img.src = src;
  });
}

/** Scale down + greyscale the page for the VLM (full-res is kept separately for cropping). */
async function prepareVisionImage(fullDataUrl: string): Promise<string> {
  const img = await loadImage(fullDataUrl);
  const scale = Math.min(1, VISION_MAX_DIM / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.filter = 'grayscale(1)';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function callOpenRouterChat(
  messages: ChatMessage[],
  settings: RagSettings,
  model: string,
  baseUrl: string,
  maxTokens: number
): Promise<ChatResp> {
  return postJson<ChatResp>('/api/ai', {
    action: 'chat',
    messages,
    config: {
      chatProvider: 'openrouter',
      chatModel: model,
      chatBaseUrl: baseUrl,
      temperature: 0.1,
      maxTokens,
    },
  });
}

/** Ask the vision model (Qwen-VL) to convert a rendered page into structured blocks. */
export async function analyzePage(
  pageNumber: number,
  visionDataUrl: string,
  settings: RagSettings
): Promise<VisionPageAnalysis> {
  const messages: ChatMessage[] = [
    { role: 'system', content: ANALYST_SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        { type: 'text', text: `${ANALYST_USER_PROMPT} Page number: ${pageNumber}` },
        { type: 'image_url', image_url: { url: visionDataUrl } },
      ],
    },
  ];
  const res = await callOpenRouterChat(messages, settings, settings.visionModel, settings.visionBaseUrl, 4096);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleanJson(res.content)) as Record<string, unknown>;
  } catch {
    throw new Error('Vision model did not return valid JSON');
  }
  return normalizeAnalysis(parsed, pageNumber, res.model || settings.visionModel);
}

/** Text-only monitor pass: review the analyst output and report problems. */
export async function runMonitor(analysis: VisionPageAnalysis, settings: RagSettings): Promise<MonitorIssue[]> {
  const compact = analysis.blocks.map(b => ({
    id: b.id,
    type: b.type,
    order: b.order,
    text: b.text ? b.text.slice(0, 500) : undefined,
    arrowTo: b.arrowTo,
    captionFor: b.captionFor,
    confidence: b.confidence,
    flags: b.flags,
  }));
  const messages: ChatMessage[] = [
    { role: 'system', content: MONITOR_SYSTEM_PROMPT },
    { role: 'user', content: 'PAGE JSON:\n' + JSON.stringify({ page: analysis.pageNumber, blocks: compact }) },
  ];
  const res = await callOpenRouterChat(messages, settings, settings.monitorModel, settings.chatBaseUrl, 1500);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleanJson(res.content)) as Record<string, unknown>;
  } catch {
    return [];
  }
  const arr = Array.isArray(parsed.issues) ? parsed.issues : [];
  const sev = (s: unknown): MonitorIssue['severity'] => (s === 'error' || s === 'info' ? s : 'warning');
  return arr.map(ri => {
    const r = (ri && typeof ri === 'object' ? ri : {}) as Record<string, unknown>;
    return {
      blockId: typeof r.blockId === 'string' ? r.blockId : undefined,
      type: typeof r.type === 'string' ? r.type : 'issue',
      severity: sev(r.severity),
      note: typeof r.note === 'string' ? r.note : '',
    };
  });
}

export function applyIssues(blocks: VisionBlock[], issues: MonitorIssue[]): void {
  for (const issue of issues) {
    if (!issue.blockId) continue;
    const b = blocks.find(x => x.id === issue.blockId);
    if (b && !b.flags.includes(issue.type)) b.flags.push(issue.type);
  }
}

export interface PageVisionRun {
  pageNumber: number;
  blocks: VisionBlock[];
  issues: MonitorIssue[];
  model?: string;
  fullDataUrl: string;
  fullWidth: number;
  fullHeight: number;
}

/** Full per-page vision pipeline: render → VLM analyst → text monitor → flags. */
export async function extractPageVision(
  pdfFile: File,
  pageNumber: number,
  settings?: RagSettings
): Promise<PageVisionRun> {
  const cfg = settings || loadRagSettings();
  const rendered = await pdfParserService.renderPageToDataUrl(pdfFile, pageNumber, VISION_RENDER_SCALE);
  const visionDataUrl = await prepareVisionImage(rendered.dataUrl);
  const analysis = await analyzePage(pageNumber, visionDataUrl, cfg);
  let issues: MonitorIssue[] = [];
  try {
    issues = await runMonitor(analysis, cfg);
  } catch (err) {
    issues = [{ type: 'monitor-failed', severity: 'warning', note: err instanceof Error ? err.message : String(err) }];
  }
  applyIssues(analysis.blocks, issues);
  return {
    pageNumber,
    blocks: analysis.blocks,
    issues,
    model: analysis.model,
    fullDataUrl: rendered.dataUrl,
    fullWidth: rendered.width,
    fullHeight: rendered.height,
  };
}

/** Crop a figure from the full-resolution page render using a normalized bbox + rotation. */
export async function cropFigureDataUrl(
  fullDataUrl: string,
  bbox: [number, number, number, number],
  rotation = 0
): Promise<string> {
  const img = await loadImage(fullDataUrl);
  const pad = Math.round(Math.max(img.width, img.height) * 0.012);
  let x1 = Math.round((bbox[0] / 1000) * img.width) - pad;
  let y1 = Math.round((bbox[1] / 1000) * img.height) - pad;
  let x2 = Math.round((bbox[2] / 1000) * img.width) + pad;
  let y2 = Math.round((bbox[3] / 1000) * img.height) + pad;
  x1 = Math.max(0, x1);
  y1 = Math.max(0, y1);
  x2 = Math.min(img.width, x2);
  y2 = Math.min(img.height, y2);
  const sw = x2 - x1;
  const sh = y2 - y1;
  if (sw < 4 || sh < 4) return fullDataUrl;
  const sideways = rotation === 90 || rotation === 270;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sideways ? sh : sw);
  canvas.height = Math.round(sideways ? sw : sh);
  const ctx = canvas.getContext('2d');
  if (!ctx) return fullDataUrl;
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(((rotation || 0) * Math.PI) / 180);
  ctx.drawImage(img, x1, y1, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.9);
}
