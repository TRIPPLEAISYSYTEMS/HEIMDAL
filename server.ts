import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import {
  createGeminiLiveClient,
  GEMINI_LIVE_MODEL,
  getProvidersWithStatus,
  runAgentTurn,
  synthesizeSpeechWithGemini,
  testProviderConnection,
  transcribeAudioWithGemini,
  validateChatRequest,
} from './server/agentService.ts';
import {
  AGENT_FUNCTION_DECLARATIONS,
  buildAgentSystemInstruction,
} from './server/agentTools.ts';
import { createIntegrationsRouter } from './server/integrationsRouter.ts';
import {
  AGENT_PROVIDERS,
  AGENT_VOICE_OPTIONS,
  DEFAULT_AGENT_SETTINGS,
  type AgentProviderId,
  type AgentSettings,
  type AgentVoiceName,
} from './src/lib/agentProviders.ts';

const PORT = Number(process.env.PORT) || 3000;
const rootDir = import.meta.dirname;
const VALID_VOICE_NAMES = new Set<AgentVoiceName>(AGENT_VOICE_OPTIONS.map((v) => v.id));
const MAX_WS_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB frame cap

function parseAllowedOrigins(): Set<string> {
  const raw = process.env.ALLOWED_ORIGIN?.trim() || '';
  const origins = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed && trimmed !== '*') {
      origins.add(trimmed);
    }
  }
  return origins;
}

const ALLOWED_ORIGINS = parseAllowedOrigins();

function isOriginAllowed(
  originHeader: string | undefined,
  req: http.IncomingMessage
): boolean {
  if (!originHeader) {
    // Non-browser / same-process requests without Origin header
    return true;
  }
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }
  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }
  const normalizedOrigin = parsedOrigin.origin;
  if (ALLOWED_ORIGINS.has(normalizedOrigin)) {
    return true;
  }

  // Same-origin check against forwarded or direct Host header
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const hostHeader = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  if (hostHeader && parsedOrigin.host === hostHeader) {
    return true;
  }

  // Allow local development origins when running locally
  if (
    process.env.NODE_ENV !== 'production' &&
    (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
  ) {
    return true;
  }

  return false;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(limit: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();

  const pruneInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, windowMs);
  pruneInterval.unref?.();

  return (clientKey: string): { allowed: boolean; retryAfterSec: number } => {
    const now = Date.now();
    const existing = buckets.get(clientKey);
    if (!existing || existing.resetAt <= now) {
      buckets.set(clientKey, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (existing.count >= limit) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };
}

function getClientIp(req: http.IncomingMessage): string {
  const forwarded =
    typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : '';
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function sanitizeAgentSettingsForServer(raw: unknown): AgentSettings {
  const src = raw && typeof raw === 'object' ? (raw as Partial<AgentSettings>) : {};
  const voiceCandidate = typeof src.voiceName === 'string' ? (src.voiceName as AgentVoiceName) : 'Zephyr';
  const voiceName: AgentVoiceName = VALID_VOICE_NAMES.has(voiceCandidate) ? voiceCandidate : 'Zephyr';
  return {
    ...DEFAULT_AGENT_SETTINGS,
    ...src,
    agentName:
      typeof src.agentName === 'string' && src.agentName.trim()
        ? src.agentName.trim().slice(0, 80)
        : DEFAULT_AGENT_SETTINGS.agentName,
    customContext:
      typeof src.customContext === 'string' ? src.customContext.slice(0, 4000) : '',
    standingInstructions:
      typeof src.standingInstructions === 'string' && src.standingInstructions.trim()
        ? src.standingInstructions.slice(0, 4000)
        : DEFAULT_AGENT_SETTINGS.standingInstructions,
    voiceName,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (preserve iframe embed compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  const chatLimiter = createRateLimiter(40, 60_000);
  const liveLimiter = createRateLimiter(12, 60_000);

  app.use('/api', (req, res, next) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const allowed = isOriginAllowed(originHeader, req);
    res.setHeader('Vary', 'Origin');

    if (originHeader) {
      if (!allowed) {
        res.status(403).json({ error: 'Cross-origin request denied.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Webhook-Secret');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const providers = getProvidersWithStatus();
    res.json({
      ok: true,
      liveModel: GEMINI_LIVE_MODEL,
      configuredProvidersCount: providers.filter((p) => p.configured).length,
    });
  });

  app.get('/api/agent/providers', (_req, res) => {
    res.json({ providers: getProvidersWithStatus() });
  });

  app.get('/api/agent/voices', (_req, res) => {
    res.json({ voices: AGENT_VOICE_OPTIONS, model: GEMINI_LIVE_MODEL });
  });

  app.post('/api/agent/chat', async (req, res) => {
    const rate = chatLimiter(getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded. Please wait ${rate.retryAfterSec}s before sending another agent request.`,
      });
      return;
    }

    try {
      const validated = validateChatRequest(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const result = await runAgentTurn(validated.data);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Agent request failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/agent/stream', async (req, res) => {
    const rate = chatLimiter(getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const validated = validateChatRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      sendEvent('step', {
        agentId: validated.data.agentId ?? 'executive',
        action: 'Analyzing context & selecting agent',
        status: 'running',
      });
      const result = await runAgentTurn(validated.data);
      if (result.handoffReason) {
        sendEvent('step', {
          agentId: result.agentUsed,
          action: result.handoffReason,
          status: 'completed',
        });
      }
      const chunks = result.replyText ? result.replyText.match(/.{1,48}(\s|$)/g) ?? [result.replyText] : [];
      for (const chunk of chunks) {
        sendEvent('delta', { text: chunk });
      }
      sendEvent('result', result);
      sendEvent('done', { ok: true });
      res.end();
    } catch (err) {
      sendEvent('error', {
        error: err instanceof Error ? err.message : 'Agent stream failed.',
      });
      res.end();
    }
  });

  app.post('/api/agent/test-connection', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim() : '';
    const valid = new Set<string>(AGENT_PROVIDERS.map((p) => p.id));
    if (!valid.has(providerRaw)) {
      res.status(400).json({ ok: false, message: 'Invalid provider ID.' });
      return;
    }
    const model = typeof body.model === 'string' ? body.model.trim() : undefined;
    const outcome = await testProviderConnection(providerRaw as AgentProviderId, model);
    res.json(outcome);
  });

  app.post('/api/ai/transcribe', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const data = typeof body.base64Data === 'string' ? body.base64Data : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm';
    if (!data || data.length > 12_000_000) {
      res.status(400).json({ error: 'Audio base64Data is required (<= 12MB).' });
      return;
    }
    try {
      const out = await transcribeAudioWithGemini(data, mimeType);
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed.' });
    }
  });

  app.post('/api/ai/tts', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const voiceRaw = typeof body.voiceName === 'string' ? (body.voiceName as AgentVoiceName) : 'Zephyr';
    const voiceName = VALID_VOICE_NAMES.has(voiceRaw) ? voiceRaw : 'Zephyr';
    if (!text) {
      res.status(400).json({ error: 'text is required.' });
      return;
    }
    try {
      const out = await synthesizeSpeechWithGemini(text, voiceName);
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'TTS synthesis failed.' });
    }
  });

  app.use('/api/integrations', createIntegrationsRouter());

  app.post('/api/webhooks/n8n/:workflowId', (req, res) => {
    const expectedSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
    const provided =
      typeof req.headers['x-webhook-secret'] === 'string'
        ? req.headers['x-webhook-secret'].trim()
        : '';
    if (expectedSecret && provided !== expectedSecret) {
      res.status(401).json({ ok: false, error: 'Invalid webhook secret.' });
      return;
    }
    res.json({
      ok: true,
      workflowId: String(req.params.workflowId).slice(0, 80),
      receivedAt: new Date().toISOString(),
    });
  });

  // Never fall through unknown /api/* requests to HTML SPA fallback
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const httpServer = http.createServer(app);

  // Live API WebSocket Bridge (/api/agent/live) for gemini-4-live voice commands
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/api/agent/live',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
    verifyClient: (info, done) => {
      if (!isOriginAllowed(info.origin, info.req)) {
        done(false, 403, 'Origin not allowed');
        return;
      }
      const rate = liveLimiter(getClientIp(info.req));
      if (!rate.allowed) {
        done(false, 429, 'Too many live voice connections');
        return;
      }
      done(true);
    },
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<
      ReturnType<NonNullable<ReturnType<typeof createGeminiLiveClient>>['live']['connect']>
    > | null = null;
    let isClosed = false;
    let connectingPromise: Promise<void> | null = null;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeLiveSession = () => {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close cleanup errors
        }
        liveSession = null;
      }
    };

    clientWs.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'init') {
        if (connectingPromise) return;

        const liveAi = createGeminiLiveClient();
        if (!liveAi) {
          safeSend({
            type: 'error',
            message:
              'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to use Gemini Live Voice.',
          });
          clientWs.close();
          return;
        }

        const agentConfig = sanitizeAgentSettingsForServer(msg.agentConfig);
        const voiceName = agentConfig.voiceName;
        const systemInstruction = buildAgentSystemInstruction(
          agentConfig,
          msg.workspaceContext,
          true
        );

        connectingPromise = (async () => {
          try {
            closeLiveSession();
            const session = await liveAi.live.connect({
              model: GEMINI_LIVE_MODEL,
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName,
                    },
                  },
                },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                tools: [{ functionDeclarations: AGENT_FUNCTION_DECLARATIONS }],
                systemInstruction,
              },
              callbacks: {
                onopen: () => {
                  if (!isClosed) {
                    safeSend({ type: 'ready', voiceName, model: GEMINI_LIVE_MODEL });
                  }
                },
                onmessage: (message: LiveServerMessage) => {
                  if (isClosed) return;
                  const content = message.serverContent;

                  if (content?.inputTranscription?.text) {
                    safeSend({
                      type: 'inputTranscript',
                      text: content.inputTranscription.text,
                    });
                  }
                  if (content?.outputTranscription?.text) {
                    safeSend({
                      type: 'outputTranscript',
                      text: content.outputTranscription.text,
                    });
                  }

                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      safeSend({ type: 'audio', data: part.inlineData.data });
                    }
                  }

                  if (content?.interrupted) {
                    safeSend({ type: 'interrupted' });
                  }
                  if (content?.turnComplete) {
                    safeSend({ type: 'turnComplete' });
                  }

                  const calls = message.toolCall?.functionCalls;
                  if (calls && calls.length > 0) {
                    safeSend({
                      type: 'toolCalls',
                      calls: calls.map((c, idx) => ({
                        id: c.id || `live_${Date.now()}_${idx}`,
                        name: c.name || 'unknown_tool',
                        args: (c.args && typeof c.args === 'object' ? c.args : {}) as Record<
                          string,
                          unknown
                        >,
                      })),
                    });
                  }
                },
                onerror: (err: unknown) => {
                  const errMsg =
                    err && typeof err === 'object' && 'message' in err
                      ? String((err as { message?: unknown }).message)
                      : 'Live voice session encountered a connection error.';
                  safeSend({ type: 'error', message: errMsg });
                },
                onclose: () => {
                  if (!isClosed) {
                    safeSend({ type: 'closed' });
                  }
                },
              },
            });

            if (isClosed) {
              try {
                session.close();
              } catch {
                // Ignore cleanup if client disconnected during handshake
              }
              return;
            }
            liveSession = session;
          } catch (err) {
            const errMsg =
              err instanceof Error ? err.message : 'Unable to connect to Gemini Live API.';
            safeSend({ type: 'error', message: errMsg });
          } finally {
            connectingPromise = null;
          }
        })();

        await connectingPromise;
        return;
      }

      if (!liveSession) return;

      if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length <= 256_000) {
        liveSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
        return;
      }

      if (msg.type === 'text' && typeof msg.text === 'string') {
        const cleanText = msg.text.trim().slice(0, 8000);
        if (cleanText) {
          liveSession.sendRealtimeInput({
            text: cleanText,
          });
        }
        return;
      }

      if (msg.type === 'toolResponses' && Array.isArray(msg.responses)) {
        const functionResponses = (
          msg.responses as { id?: unknown; name?: unknown; result?: unknown }[]
        )
          .slice(0, 20)
          .filter((r) => typeof r?.name === 'string' && r.name.length > 0)
          .map((r, idx) => ({
            id: typeof r.id === 'string' && r.id ? r.id : `live_res_${idx}`,
            name: String(r.name),
            response: { result: r.result ?? {} },
          }));
        if (functionResponses.length > 0) {
          liveSession.sendToolResponse({ functionResponses });
        }
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      closeLiveSession();
    });

    clientWs.on('error', () => {
      isClosed = true;
      closeLiveSession();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(rootDir, 'dist');
    const setNoStoreHeaders = (res: express.Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    };
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const baseName = path.basename(filePath);
          if (
            baseName === 'index.html' ||
            baseName === '404.html' ||
            baseName === 'sw.js' ||
            baseName === 'registerSW.js' ||
            baseName === 'manifest.webmanifest'
          ) {
            setNoStoreHeaders(res);
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        setNoStoreHeaders(res);
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Heimdal full-stack server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    for (const client of wss.clients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // Ignore close errors
      }
    }
    wss.close(() => {
      httpServer.close(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start Heimdal server:', err);
  process.exit(1);
});
