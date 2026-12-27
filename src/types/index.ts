import { Timestamp } from 'firebase/firestore';

export interface BaseEntity {
  id: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SnippetTag {
  tagId: string;
  weight: number; // 1-100
  distance: number; // 1-10
}

export interface CitationAuthor {
  lastName: string;
  initials: string;
}

export interface ConceptualMetadata {
  relatedConcepts: string[];
  teachingContext: string;
  applicableTo: string[];
}

export interface LinkedItem {
  itemId: string;
  itemType: 'snippet' | 'deepening' | 'media';
}

export interface ReferenceEntity extends BaseEntity {
  // Core fields
  title: string;
  sourceType: 'book' | 'journal' | 'website' | 'other' | 'bahai-text' | 'religious-scripture' | 'spiritual-concept' | 'oral-tradition';
  citationFormat: 'apa-7' | 'chicago' | 'bahai' | 'religious' | 'descriptive' | 'custom';

  // Academic publication fields (optional)
  authors?: CitationAuthor[];
  year?: number;
  publisher?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  accessDate?: Timestamp;

  // Bahai/Spiritual fields (optional)
  speaker?: string;
  date?: Timestamp;
  transcribedBy?: string;
  conceptualMeta?: ConceptualMetadata;

  // Formatted output & validation
  formattedAPA: string;
  validationStatus: 'pending' | 'valid' | 'invalid' | 'offline-check';
  validatedAt?: Timestamp;
  validationErrors?: string[];

  // Linking to snippets, deepenings, media
  linkedItems?: LinkedItem[];

  // Metadata
  createdBy: string;
}

export interface ContentReference {
  refId: string;
  page?: string;
  context?: string;
  relationshipType?: 'cites' | 'illustrates' | 'derived-from' | 'contradicts' | 'extends';
}

export interface ParallelRefCandidate {
  title: string;
  authors?: CitationAuthor[];
  year?: number;
  publisher?: string;
  url?: string;
  doi?: string;
  formattedCitation: string;
  relevanceScore: number;        // 0-1 how well it supports the same point
  relevanceExplanation: string;  // LLM's reasoning for the match
  sourceOfSuggestion: 'existing-library' | 'crossref' | 'google-books' | 'llm-knowledge';
}

export interface ParallelRefResult {
  urlAnalysis: {
    thesis: string;
    topics: string[];
    confidence: number;
  };
  candidates: ParallelRefCandidate[];
  existingLibraryMatches: ReferenceEntity[];
}

export interface TagEntity extends BaseEntity {
  name: string;
  count: number;
  mediaIds?: string[];
}

export interface FiresideFamily extends BaseEntity {
  uid: string;
  name: string;
  description: string;
}

export interface Fireside extends BaseEntity {
  firesideFamilyId: string;
  name: string;
  description: string;
  date: Timestamp;
}

export interface Snippet extends BaseEntity {
  firesideId: string;
  name: string;
  text: string; // Markdown
  naturalOrder: number;
  tags: SnippetTag[];
  references?: ContentReference[];
  visibility: 'public' | 'private';
}

export interface Deepening extends BaseEntity {
  snippetId: string;
  name: string;
  text: string; // Markdown
  tags: SnippetTag[];
  references?: ContentReference[];
  mediaIds?: string[];
}

export interface SupportingMaterial extends BaseEntity {
  sourceIds: string[]; // unique IDs
  sourceType: 'snippet' | 'deepening';
  text: string;
  mediaIds?: string[];
}

export interface Media extends BaseEntity {
  name: string;
  description: string;
  ipfsLink: string;
  size: number; // in bytes
  type: string; // MIME type e.g. "image/jpeg"
  dimensions?: string; // e.g. "1920x1080"
  references?: ContentReference[];
}

export interface Comment extends BaseEntity {
  sourceId: string;
  sourceType: 'snippet' | 'deepening';
  userId: string;
  text: string;
  mediaIds?: string[];
}

export interface OutlineItem {
  itemId: string;
  type: 'snippet' | 'deepening' | 'media';
  refId: string;
  isVisible: boolean;
  children?: OutlineItem[];
}

export interface Outline extends BaseEntity {
  userId: string;
  title: string;
  items: OutlineItem[];
  markdown?: string;
  isPublic: boolean;
}

// ─── PDF Integration Types ───────────────────────────────────────────────────

export type ChunkType = 'text' | 'image' | 'heading';

export interface ParsedChunk {
  localId: string;
  type: ChunkType;
  order: number;
  pageNumber: number;
  content: string;
  imageUrl?: string;
  imageBase64?: string;
  firebaseStoragePath?: string;
  notes: string;
  action: 'keep' | 'delete' | 'deepening' | 'skip';
  editedContent?: string;
  references?: ContentReference[];
  marks: { type: string; note: string }[];
  originalContent?: string;
  scanVersion: number;
  scanHistory: { content: string; type: ChunkType; timestamp: number }[];
}

export interface FiresideBatch {
  firesideName: string;
  firesideIndex: number;
  chunks: ParsedChunk[];
  status: 'pending' | 'approved' | 'skipped';
  targetFamilyId?: string;
}

// ─── Fireside Integration Pipeline Types ──────────────────────────────────────

export type SnippetStatus =
  | 'IN-REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'MERGED'
  | 'DEEPENING'
  | 'UNDER-RESEARCH';

export type UniversalFiresideCategory =
  | 'Why Life'
  | 'The Proofs for Jesus Christ'
  | 'The Proofs for BahaUllah'
  | 'The Covenant'
  | 'The Proofs for the Establisher'
  | 'The Great Pyramid of Giza'
  | 'The Lambs Explanations and Commentaries on The Book of Revelations'
  | 'UNCATEGORIZED';

export const UNIVERSAL_FIRESIDE_CATEGORIES: UniversalFiresideCategory[] = [
  'Why Life',
  'The Proofs for Jesus Christ',
  'The Proofs for BahaUllah',
  'The Covenant',
  'The Proofs for the Establisher',
  'The Great Pyramid of Giza',
  'The Lambs Explanations and Commentaries on The Book of Revelations',
];

export type AnnotationType = 'grammar' | 'unclear-word' | 'ocr-artifact' | 'double-column-mix' | 'other';

export interface IntegratedSnippet {
  localId: string;
  text: string;
  order: number;
  status: SnippetStatus;
  category: UniversalFiresideCategory;
  categoryConfidence: number;
  isTransitionBoundary: boolean;
  transitionConfidence?: number;
  pageNumber: number;
  sourcePdf: string;
  annotation?: string;
  annotationType?: AnnotationType;
}

export interface IntegratedImage {
  localId: string;
  cropBounds: { x: number; y: number; width: number; height: number };
  fullPageImageUrl: string;
  croppedImageUrl?: string;
  firebaseStoragePath: string;
  geminiLabel: string;
  pageNumber: number;
  sourcePdf: string;
  order: number;
  status: SnippetStatus;
  category: UniversalFiresideCategory;
  categoryConfidence: number;
  annotation?: string;
}

export interface TransitionEntry {
  firesideNumber: number;
  category: UniversalFiresideCategory;
  /** Display/import name from the guide's "Fireside" column (falls back to category). */
  name?: string;
  pdfFilename: string;
  pageNumber: number;
  /** Optional "END: N" hint from the guide — ends the scan on this page and marks the group's terminal fireside. */
  endPage?: number;
  /** Optional start descriptor from the START cell (e.g. "At the end of first paragraph", "After first image"). */
  startDetail?: string;
  /** Optional end descriptor from the END cell (e.g. 'At the end of the fifth paragraph "world will belong to it."'). */
  endDetail?: string;
  /** Optional trailing annotation from the guide (e.g. "VERIFY"). */
  note?: string;
}

export interface PDFProcessingPlan {
  category: UniversalFiresideCategory;
  pdfFilename: string;
  startPage: number;
  endPage: number; // computed: start of next fireside - 1, or last page of PDF chain
}

export interface IntegrationJob extends BaseEntity {
  guideFilePath: string;
  familyId: string;
  familyName: string;
  pdfFiles: string[];
  transitions: TransitionEntry[];
  processingPlan: PDFProcessingPlan[];
  uploadedBy: string;
  processedBy: string;
  status: 'PENDING' | 'PROCESSING' | 'IN-REVIEW' | 'COMPLETE' | 'ERROR';
  currentPlanIndex: number;
  currentPage: number;
  totalPages: number;
  categoryResults: {
    [category: string]: {
      snippets: IntegratedSnippet[];
      images: IntegratedImage[];
    }
  };
  processedPdfs: {
    [pdfFilename: string]: {
      status: 'complete' | 'partial' | 'error' | 'pending';
      pagesProcessed: number;
      totalPages: number;
      firesidesContributed: string[];
    }
  };
  logEntries: { timestamp: Timestamp; level: 'info' | 'warning' | 'error'; message: string }[];
  errorAt?: { planIndex: number; page: number; step: string; message: string };
}

// ─── RAG / Embeddings Types ──────────────────────────────────────────────────

/** A single embeddable unit derived from a snippet or deepening. */
export interface EmbeddingChunk {
  sourceType: 'snippet' | 'deepening';
  sourceId: string;
  firesideId: string;
  parentSnippetId?: string;
  name: string;
  category?: string;
  tagIds: string[];
  visibility: 'public' | 'private';
  chunkIndex: number;
  text: string;
  contentHash: string;
}

/** Client-adjustable AI/RAG configuration (persisted in the browser). */
export interface RagSettings {
  chatProvider: 'openrouter' | 'ollama';
  chatModel: string;
  chatBaseUrl: string;
  /** Vision (VLM) model for scanned-page extraction (OpenRouter). */
  visionModel: string;
  visionBaseUrl: string;
  /** Text model that reviews the vision output and flags issues. */
  monitorModel: string;
  temperature: number;
  embedProvider: 'ollama';
  embedModel: string;
  embedBaseUrl: string;
  embedDim: number;
  qdrantUrl: string;
  qdrantCollection: string;
  qdrantApiKey?: string;
  topK: number;
  scoreThreshold: number;
}

/** A retrieval hit returned by semantic (or lexical fallback) search. */
export interface RetrievalHit {
  sourceType: 'snippet' | 'deepening';
  sourceId: string;
  firesideId?: string;
  parentSnippetId?: string;
  name?: string;
  text: string;
  score: number;
  scoreSemantic?: number;
  scoreKeyword?: number;
}

/** A grounded citation attached to a RAG answer. */
export interface RagCitation {
  index: number;
  sourceType: 'snippet' | 'deepening';
  sourceId: string;
  firesideId?: string;
  name?: string;
  text: string;
  score: number;
}

/** Result of a grounded RAG answer (or an insufficient-sources fallback). */
export interface RagAnswer {
  answer: string;
  citations: RagCitation[];
  model: string;
  provider: string;
  grounded: boolean;
}

/** Stats returned after a reindex run. */
export interface ReindexResult {
  snippets: number;
  deepenings: number;
  chunks: number;
  indexed: number;
  skipped: number;
}

// ─── Vision Extraction Types (scanned pages) ─────────────────────────────────

export type VisionBlockType =
  | 'paragraph'
  | 'heading'
  | 'caption'
  | 'image'
  | 'arrow'
  | 'handwriting'
  | 'unknown';

/** A block detected on a scanned page image by the VLM analyst. */
export interface VisionBlock {
  id: string;
  type: VisionBlockType;
  /** Normalised bbox 0–1000, [x1, y1, x2, y2] (top-left origin). */
  bbox: [number, number, number, number];
  rotation?: 0 | 90 | 180 | 270;
  text?: string;
  description?: string;
  captionFor?: string;
  arrowTo?: string;
  order: number;
  confidence?: number;
  flags: string[];
}

export interface VisionPageAnalysis {
  pageNumber: number;
  columns?: number;
  blocks: VisionBlock[];
  flags: string[];
  model?: string;
}

export interface MonitorIssue {
  blockId?: string;
  type: string;
  severity: 'info' | 'warning' | 'error';
  note: string;
}

export interface VisionExtractionResult {
  pageNumber: number;
  blocks: VisionBlock[];
  issues: MonitorIssue[];
  model?: string;
}
