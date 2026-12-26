'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RetrievalHit, RagAnswer, ReindexResult } from '@/types';
import { semanticSearch, answer as ragAnswer, ragHealth } from '@/services/ragService';
import { reindexAll } from '@/services/embeddingService';
import { Search, Sparkles, Loader, Database, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';

type Mode = 'search' | 'answer';

export default function AdminRagPage() {
  const { profile } = useAuth();
  const router = useRouter();

  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<Mode>('search');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<RetrievalHit[]>([]);
  const [result, setResult] = useState<RagAnswer | null>(null);

  const [reindexing, setReindexing] = useState(false);
  const [progress, setProgress] = useState<string>('');
  const [reindexResult, setReindexResult] = useState<ReindexResult | null>(null);
  const [health, setHealth] = useState<Awaited<ReturnType<typeof ragHealth>> | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    if (profile && profile.role !== 'Admin' && profile.role !== 'SuperAdmin') router.push('/');
  }, [profile, router]);

  const handleRun = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    setHits([]);
    setResult(null);
    try {
      if (mode === 'search') {
        const found = await semanticSearch(q);
        setHits(found);
      } else {
        const res = await ragAnswer(q);
        setResult(res);
        setHits(res.citations.map(c => ({
          sourceType: c.sourceType,
          sourceId: c.sourceId,
          firesideId: c.firesideId,
          name: c.name,
          text: c.text,
          score: c.score,
        })));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleReindex = async () => {
    setReindexing(true);
    setProgress('Starting…');
    setReindexResult(null);
    setError(null);
    try {
      const res = await reindexAll(undefined, (done, total, note) => {
        setProgress(`${note} (${done}/${total})`);
      });
      setReindexResult(res);
      setProgress('Done');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setProgress('');
    } finally {
      setReindexing(false);
    }
  };

  const handleHealth = async () => {
    setHealthError(null);
    try {
      setHealth(await ragHealth());
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <Sparkles className="h-7 w-7" /> AI Search &amp; Answers
        </h1>
        <p className="text-muted-foreground">
          Semantic retrieval over the archive (Qdrant + Ollama embeddings), with grounded answers from OpenRouter.
          Falls back to keyword search if AI/Qdrant is unavailable.
        </p>
      </div>

      <form onSubmit={handleRun} className="bg-card rounded-lg border border-border p-4 space-y-3">
        <div className="flex gap-2 max-w-sm">
          <Button type="button" size="sm" variant={mode === 'search' ? 'default' : 'outline'} onClick={() => setMode('search')}>
            <Search className="mr-1 h-4 w-4" /> Search
          </Button>
          <Button type="button" size="sm" variant={mode === 'answer' ? 'default' : 'outline'} onClick={() => setMode('answer')}>
            <Sparkles className="mr-1 h-4 w-4" /> Ask (grounded)
          </Button>
        </div>
        <div className="flex gap-2">
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={mode === 'search' ? 'Search the archive semantically…' : 'Ask a question grounded in the archive…'}
          />
          <Button type="submit" disabled={loading || !query.trim()}>
            {loading ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : (mode === 'search' ? <Search className="mr-2 h-4 w-4" /> : <Sparkles className="mr-2 h-4 w-4" />)}
            {loading ? 'Working…' : (mode === 'search' ? 'Search' : 'Ask')}
          </Button>
        </div>
      </form>

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
      )}

      {result && (
        <div className="bg-card rounded-lg border border-border p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {result.grounded
              ? <CheckCircle2 className="h-4 w-4 text-primary" />
              : <XCircle className="h-4 w-4 text-destructive" />}
            {result.provider} · {result.model} · {result.grounded ? 'grounded in sources' : 'not grounded'}
          </div>
          <div className="whitespace-pre-wrap text-foreground">{result.answer}</div>
        </div>
      )}

      {hits.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-semibold text-foreground">{result ? 'Sources' : `Results (${hits.length})`}</h2>
          <div className="divide-y divide-border bg-card rounded-lg border border-border">
            {hits.map((h, i) => (
              <div key={`${h.sourceType}-${h.sourceId}-${i}`} className="p-4 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-foreground">
                    {result ? `[${i + 1}] ` : ''}{h.name || h.sourceId}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {h.sourceType} · score {h.score.toFixed(3)}{h.scoreKeyword != null && !h.scoreSemantic ? ' (keyword)' : ''}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap line-clamp-4">{h.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-card rounded-lg border border-border p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <Database className="h-4 w-4" /> Vector index
            </h2>
            <p className="text-sm text-muted-foreground">
              Embed all snippets and deepenings and rebuild the Qdrant collection. Re-run after content changes.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleHealth}>
              <CheckCircle2 className="mr-2 h-4 w-4" /> Check health
            </Button>
            <Button onClick={handleReindex} disabled={reindexing}>
              {reindexing ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Reindex all content
            </Button>
          </div>
        </div>

        {progress && <div className="text-sm text-muted-foreground">{progress}</div>}

        {reindexResult && (
          <div className="text-sm text-foreground">
            Indexed <strong>{reindexResult.indexed}</strong> chunks from {reindexResult.snippets} snippets and {reindexResult.deepenings} deepenings.
          </div>
        )}

        {healthError && (
          <div className="text-sm text-destructive">{healthError}</div>
        )}

        {health && (
          <div className="text-sm space-y-1">
            <div className="flex items-center gap-2">
              {health.ai.openrouterConfigured ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <XCircle className="h-4 w-4 text-destructive" />}
              OpenRouter key {health.ai.openrouterConfigured ? 'detected' : 'missing'}
            </div>
            <div className="flex items-center gap-2">
              {health.qdrant.ok ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <XCircle className="h-4 w-4 text-destructive" />}
              Qdrant {health.qdrant.ok ? 'reachable' : 'unreachable'} at {health.qdrant.url} · {health.count} point(s)
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
