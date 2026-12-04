import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import {
  createGeminiClient,
  getProvidersWithStatus,
  runAgentTurn,
} from './server/agentService.ts';
import type { AgentChatRequest } from './server/agentService.ts';
import {
  AGENT_FUNCTION_DECLARATIONS,
  buildAgentSystemInstruction,
} from './server/agentTools.ts';
import { DEFAULT_AGENT_SETTINGS } from './src/lib/agentProviders.ts';
import type { AgentSettings } from './src/lib/agentProviders.ts';

const PORT = Number(process.env.PORT) || 3000;
const rootDir = import.meta.dirname;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.use('/api', (req, res, next) => {
    const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim() || '*';
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/agent/providers', (_req, res) => {
    res.json({ providers: getProvidersWithStatus() });
  });

  app.post('/api/agent/chat', async (req, res) => {
    try {
      const body = req.body as AgentChatRequest;
      if (!body || !Array.isArray(body.messages)) {
        res.status(400).json({ error: 'Invalid request body: messages array is required.' });
        return;
      }
      const result = await runAgentTurn(body);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Agent request failed.';
      res.status(500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  // Live API WebSocket Bridge (/api/agent/live) for gemini-3.8-live voice commands
  const wss = new WebSocketServer({ server: httpServer, path: '/api/agent/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<NonNullable<ReturnType<typeof createGeminiClient>>['live']['connect']>> | null =
      null;
    let isClosed = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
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
        const ai = createGeminiClient();
        if (!ai) {
          safeSend({
            type: 'error',
            message:
              'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to use Gemini Live Voice.',
          });
          clientWs.close();
          return;
        }

        const agentConfig = {
          ...DEFAULT_AGENT_SETTINGS,
          ...((msg.agentConfig as Partial<AgentSettings>) || {}),
        };
        const voiceName = agentConfig.voiceName || 'Zephyr';
        const systemInstruction = buildAgentSystemInstruction(
          agentConfig,
          msg.workspaceContext,
          true
        );

        try {
          if (liveSession) {
            liveSession.close();
            liveSession = null;
          }
          liveSession = await ai.live.connect({
            model: 'gemini-3.8-live',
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
                  safeSend({ type: 'ready', voiceName, model: 'gemini-3.8-live' });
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
                      args: c.args ?? {},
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
        } catch (err) {
          const errMsg =
            err instanceof Error ? err.message : 'Unable to connect to Gemini Live API.';
          safeSend({ type: 'error', message: errMsg });
        }
        return;
      }

      if (!liveSession) return;

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        liveSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
        return;
      }

      if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        liveSession.sendRealtimeInput({
          text: msg.text.trim(),
        });
        return;
      }

      if (msg.type === 'toolResponses' && Array.isArray(msg.responses)) {
        const functionResponses = (
          msg.responses as { id: string; name: string; result: unknown }[]
        ).map((r) => ({
          id: r.id,
          name: r.name,
          response: { result: r.result },
        }));
        liveSession.sendToolResponse({ functionResponses });
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close cleanup errors
        }
        liveSession = null;
      }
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Heimdal full-stack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Heimdal server:', err);
  process.exit(1);
});
