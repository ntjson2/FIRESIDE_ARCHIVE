'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RagSettings } from '@/types';
import { loadRagSettings, saveRagSettings, resetRagSettings } from '@/lib/aiSettings';
import { ragHealth } from '@/services/ragService';
import { Save, RotateCcw, Loader, CheckCircle2, XCircle, Settings } from 'lucide-react';

type HealthState = Awaited<ReturnType<typeof ragHealth>> | null;

export default function AdminSettingsPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const [settings, setSettings] = useState<RagSettings>(() => loadRagSettings());
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthState>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile && profile.role !== 'Admin' && profile.role !== 'SuperAdmin') router.push('/');
  }, [profile, router]);

  useEffect(() => { setSettings(loadRagSettings()); }, []);

  const update = <K extends keyof RagSettings>(key: K, value: RagSettings[K]) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };
  const num = (v: string, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  const handleSave = () => {
    setSaving(true);
    setError(null);
    try {
      saveRagSettings(settings);
      setSavedAt(new Date().toLocaleTimeString());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSettings(resetRagSettings());
    setSavedAt(new Date().toLocaleTimeString());
  };

  const handleTest = async () => {
    setTesting(true);
    setError(null);
    setHealth(null);
    try {
      const result = await ragHealth(settings);
      setHealth(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <Settings className="h-7 w-7" /> AI / RAG Settings
        </h1>
        <p className="text-muted-foreground">
          Adjust the chat model, embedding model, and vector database used by AI search &amp; answers.
          Stored in this browser (localStorage).
        </p>
      </div>

      <div className="bg-card rounded-lg border border-border p-5 space-y-5">
        <h2 className="font-semibold text-foreground">Chat provider</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label htmlFor="chatProvider">Provider</Label>
            <select
              id="chatProvider"
              value={settings.chatProvider}
              onChange={e => update('chatProvider', e.target.value as RagSettings['chatProvider'])}
              className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="openrouter">OpenRouter (cloud)</option>
              <option value="ollama">Ollama (local fallback)</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="chatModel">Chat model</Label>
            <Input id="chatModel" value={settings.chatModel} onChange={e => update('chatModel', e.target.value)} placeholder="deepseek/deepseek-v4.1-flash" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="chatBaseUrl">Chat base URL</Label>
            <Input id="chatBaseUrl" value={settings.chatBaseUrl} onChange={e => update('chatBaseUrl', e.target.value)} placeholder="https://openrouter.ai/api/v1" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="temperature">Temperature</Label>
            <Input id="temperature" type="number" step="0.05" min="0" max="1" value={settings.temperature} onChange={e => update('temperature', num(e.target.value, 0.1))} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          The OpenRouter API key is read server-side from <code className="font-mono">OPENROUTER_API_KEY</code> in <code className="font-mono">.env.local</code>; it is never sent to the browser.
        </p>
      </div>

      <div className="bg-card rounded-lg border border-border p-5 space-y-5">
        <h2 className="font-semibold text-foreground">Vision extraction (scanned pages)</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label htmlFor="visionModel">Vision (VLM) model</Label>
            <Input id="visionModel" value={settings.visionModel} onChange={e => update('visionModel', e.target.value)} placeholder="qwen/qwen2.5-vl-32b-instruct" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="visionBaseUrl">Vision base URL</Label>
            <Input id="visionBaseUrl" value={settings.visionBaseUrl} onChange={e => update('visionBaseUrl', e.target.value)} placeholder="https://openrouter.ai/api/v1" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="monitorModel">Monitor model (reviews output)</Label>
            <Input id="monitorModel" value={settings.monitorModel} onChange={e => update('monitorModel', e.target.value)} placeholder="deepseek/deepseek-v4.1-flash" />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Pages with no text layer are rendered to an image, read by the vision model (blocks + bboxes + flags), and reviewed by the monitor model. Both use OpenRouter with <code className="font-mono">OPENROUTER_API_KEY</code>.
        </p>
      </div>

      <div className="bg-card rounded-lg border border-border p-5 space-y-5">
        <h2 className="font-semibold text-foreground">Embeddings (open-source, Ollama)</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label htmlFor="embedModel">Embedding model</Label>
            <Input id="embedModel" value={settings.embedModel} onChange={e => update('embedModel', e.target.value)} placeholder="nomic-embed-text" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="embedBaseUrl">Ollama base URL</Label>
            <Input id="embedBaseUrl" value={settings.embedBaseUrl} onChange={e => update('embedBaseUrl', e.target.value)} placeholder="http://localhost:11434" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="embedDim">Embedding dimensions</Label>
            <Input id="embedDim" type="number" value={settings.embedDim} onChange={e => update('embedDim', num(e.target.value, 768))} />
          </div>
        </div>
      </div>

      <div className="bg-card rounded-lg border border-border p-5 space-y-5">
        <h2 className="font-semibold text-foreground">Qdrant (open-source vector DB)</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label htmlFor="qdrantUrl">Qdrant URL</Label>
            <Input id="qdrantUrl" value={settings.qdrantUrl} onChange={e => update('qdrantUrl', e.target.value)} placeholder="http://localhost:6333" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="qdrantCollection">Collection</Label>
            <Input id="qdrantCollection" value={settings.qdrantCollection} onChange={e => update('qdrantCollection', e.target.value)} placeholder="fireside_chunks" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="qdrantApiKey">API key (optional)</Label>
            <Input id="qdrantApiKey" type="password" value={settings.qdrantApiKey || ''} onChange={e => update('qdrantApiKey', e.target.value)} placeholder="leave blank for local" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="topK">Top K results</Label>
            <Input id="topK" type="number" min="1" max="50" value={settings.topK} onChange={e => update('topK', num(e.target.value, 8))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="scoreThreshold">Minimum score threshold</Label>
            <Input id="scoreThreshold" type="number" step="0.01" min="0" max="1" value={settings.scoreThreshold} onChange={e => update('scoreThreshold', num(e.target.value, 0.35))} />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Save settings
        </Button>
        <Button variant="outline" onClick={handleReset}>
          <RotateCcw className="mr-2 h-4 w-4" /> Reset defaults
        </Button>
        <Button variant="outline" onClick={handleTest} disabled={testing}>
          {testing ? <Loader className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
          Test connections
        </Button>
        {savedAt && <span className="text-sm text-muted-foreground">Saved at {savedAt}</span>}
      </div>

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
      )}

      {health && (
        <div className="bg-card rounded-lg border border-border p-4 space-y-2 text-sm">
          <div className="flex items-center gap-2">
            {health.ai.openrouterConfigured ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <XCircle className="h-4 w-4 text-destructive" />}
            OpenRouter key {health.ai.openrouterConfigured ? 'detected on server' : 'not configured'}
            <span className="text-muted-foreground">· default model: {health.ai.chatModel}</span>
          </div>
          <div className="flex items-center gap-2">
            {health.qdrant.ok ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <XCircle className="h-4 w-4 text-destructive" />}
            Qdrant {health.qdrant.ok ? 'reachable' : 'unreachable'} at {health.qdrant.url}
            <span className="text-muted-foreground">· indexed points: {health.count}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            Embedding: {health.ai.embedModel} @ {health.ai.embedBaseUrl}
          </div>
        </div>
      )}
    </div>
  );
}
