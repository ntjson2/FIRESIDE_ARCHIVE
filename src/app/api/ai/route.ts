import { NextRequest, NextResponse } from 'next/server';
import { embedTexts, chatCompletion, serverHealth, type ChatMessage, type ServerAIConfig } from '@/lib/aiProviders';

export const runtime = 'nodejs';

interface AIRequestBody {
  action: 'embed' | 'chat' | 'health';
  texts?: string[];
  messages?: ChatMessage[];
  config?: ServerAIConfig;
}

export async function POST(req: NextRequest) {
  let body: AIRequestBody;
  try {
    body = (await req.json()) as AIRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  try {
    switch (body.action) {
      case 'health':
        return NextResponse.json({ ok: true, ...serverHealth() });

      case 'embed': {
        const texts = body.texts || [];
        if (!Array.isArray(texts) || texts.length === 0) {
          return NextResponse.json({ error: 'No texts to embed' }, { status: 400 });
        }
        const result = await embedTexts(texts, body.config || {});
        const dim = result.vectors[0]?.length ?? 0;
        return NextResponse.json({ ok: true, vectors: result.vectors, model: result.model, dim });
      }

      case 'chat': {
        const messages = body.messages || [];
        if (messages.length === 0) {
          return NextResponse.json({ error: 'No messages provided' }, { status: 400 });
        }
        const result = await chatCompletion(messages, body.config || {});
        return NextResponse.json({ ok: true, ...result });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${String(body.action)}` }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
