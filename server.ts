import 'dotenv/config';
import './server/loadEnvJson.ts';
import './server/sentryInstrument.ts';
import * as Sentry from '@sentry/node';
import express from 'express';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import {
  createGeminiLiveClient,
  GEMINI_LIVE_MODEL,
  getProvidersWithStatus,
  getSuggestedFastModel,
  runAgentTurn,
  runAgentTurnStream,
  runByokTurnStream,
  runCompareTurns,
  synthesizeSpeechWithGemini,
  testByokProviderConnection,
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
  createDualRateLimiter,
  createRequireAuthMiddleware,
  extractBearerToken,
  extractWsTicketFromReq,
  getClientIp,
  isGuestRequest,
  logSupabaseConfigCheck,
  verifySupabaseAccessToken,
  WsTicketStore,
  type AuthenticatedRequest,
  type TokenVerifier,
} from './server/ai/authMiddleware.ts';
import {
  createA2ARouter,
  createAgentOsRouter,
  createMcpRouter,
} from './server/agentProtocolRouter.ts';
import {
  createPrivacyProtectedRouter,
  createPrivacyPublicRouter,
  handleDeleteAccountRequest,
} from './server/accountPrivacyRouter.ts';
import {
  attachPilotWebSocketServer,
  createPilotProtectedRouter,
  createPilotPublicRouter,
} from './server/pilot/pilotRouter.ts';
import {
  buildComboPlan,
  getComboStatus,
  resolveOmniRouteConfig,
  validateOmniRouteUrl,
} from './server/ai/comboRouter.ts';
import { ProviderCallError } from './server/ai/providerErrors.ts';
import { sharedProviderRegistry } from './server/ai/providerRegistry.ts';
import { setOllamaEndpointForUser } from './server/ai/providers/ollamaProvider.ts';
import { sharedQuotaManager } from './server/ai/quotaManager.ts';
import { discoverModelsForByok } from './server/ai/modelDiscovery.ts';
import {
  clearUserProviderCredential,
  maskSecretPreview,
  setUserProviderCredential,
} from './server/ai/userProviderCredentials.ts';
import {
  AGENT_PROVIDERS,
  AGENT_VOICE_OPTIONS,
  DEFAULT_AGENT_SETTINGS,
  type AgentProviderId,
  type AgentSettings,
  type AgentVoiceName,
} from './src/lib/agentProviders.ts';
import { APP_RELEASE_VERSION, RELEASE_NOTES } from './src/data/releaseNotes.ts';

const PORT = Number(process.env.PORT) || 3000;
const rootDir = fs.existsSync(path.resolve(import.meta.dirname, 'dist'))
  ? import.meta.dirname
  : process.cwd();
const VALID_PROVIDER_IDS = new Set<AgentProviderId>(AGENT_PROVIDERS.map((p) => p.id));
const VALID_VOICE_NAMES = new Set<AgentVoiceName>(AGENT_VOICE_OPTIONS.map((v) => v.id));
const MODEL_ID_PATTERN = /^[a-zA-Z0-9._:/@-]{1,160}$/;
const MAX_WS_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB frame cap

function parseAllowedOrigins(): Set<string> {
  const raw = process.env.ALLOWED_ORIGIN?.trim() || '';
  const origins = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed origin entries so a bad value never breaks CORS silently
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
  const normalizedOrigin = parsedOrigin.origin.toLowerCase();
  if (ALLOWED_ORIGINS.has(normalizedOrigin)) {
    return true;
  }

  const normalizeHostHeader = (rawHost: string, protocol: string): string => {
    const cleaned = rawHost.trim().toLowerCase();
    if (protocol === 'https:' && cleaned.endsWith(':443')) {
      return cleaned.slice(0, -4);
    }
    if (protocol === 'http:' && cleaned.endsWith(':80')) {
      return cleaned.slice(0, -3);
    }
    return cleaned;
  };

  const forwardedHeader = typeof req.headers.forwarded === 'string' ? req.headers.forwarded : '';
  const forwardedHostMatch = forwardedHeader.match(/host=([^;\s,]+)/i);
  const rfcForwardedHost = forwardedHostMatch ? forwardedHostMatch[1].replace(/^"|"$/g, '').trim() : '';

  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const hostHeader =
    forwardedHost ||
    rfcForwardedHost ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  if (
    hostHeader &&
    parsedOrigin.host.toLowerCase() === normalizeHostHeader(hostHeader, parsedOrigin.protocol)
  ) {
    return true;
  }

  if (
    process.env.NODE_ENV !== 'production' &&
    (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
  ) {
    return true;
  }

  return false;
}

function sanitizeAgentSettingsForServer(raw: unknown): AgentSettings {
  const src = raw && typeof raw === 'object' ? (raw as Partial<AgentSettings>) : {};
  const voiceCandidate =
    typeof src.voiceName === 'string' ? (src.voiceName as AgentVoiceName) : 'Zephyr';
  const voiceName: AgentVoiceName = VALID_VOICE_NAMES.has(voiceCandidate)
    ? voiceCandidate
    : 'Zephyr';
  return {
    ...DEFAULT_AGENT_SETTINGS,
    ...src,
    agentName:
      typeof src.agentName === 'string' && src.agentName.trim()
        ? src.agentName.trim().slice(0, 80)
        : DEFAULT_AGENT_SETTINGS.agentName,
    customContext: typeof src.customContext === 'string' ? src.customContext.slice(0, 4000) : '',
    standingInstructions:
      typeof src.standingInstructions === 'string' && src.standingInstructions.trim()
        ? src.standingInstructions.slice(0, 4000)
        : DEFAULT_AGENT_SETTINGS.standingInstructions,
    voiceName,
  };
}

function httpStatusForProviderError(err: unknown): number {
  if (err instanceof ProviderCallError) {
    if (err.details.code === 'auth_failed') return 401;
    if (err.details.code === 'rate_limited' || err.details.code === 'quota_exhausted') return 429;
    if (
      err.details.code === 'invalid_request' ||
      err.details.code === 'unsupported_capability'
    ) {
      return 400;
    }
    if (err.details.code === 'timeout') return 504;
    if (err.details.code === 'network' || err.details.code === 'model_unavailable') return 502;
  }
  return 500;
}

export interface BuildAppOptions {
  verifyToken?: TokenVerifier;
}

export function buildHeimdalApp(options: BuildAppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const resolvedVerifier = options.verifyToken ?? verifySupabaseAccessToken;
  const requireAuth = createRequireAuthMiddleware({
    verifyToken: resolvedVerifier,
  });
  const wsTicketStore = new WsTicketStore(45_000);
  const chatLimiter = createDualRateLimiter(45, 90, 60_000);
  const testLimiter = createDualRateLimiter(20, 40, 60_000);
  const wsTicketLimiter = createDualRateLimiter(60, 120, 60_000);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (process.env.NODE_ENV === 'production' || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use('/api', (req, res, next) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const allowed = isOriginAllowed(originHeader, req);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');

    if (originHeader) {
      if (!allowed) {
        res.status(403).json({ error: 'Cross-origin request denied.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Webhook-Secret, X-Heimdal-Guest, Idempotency-Key, sentry-trace, baggage, traceparent'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: APP_RELEASE_VERSION,
      liveModel: GEMINI_LIVE_MODEL,
      authRequired: true,
      agentProtocols: ['mcp', 'a2a', 'json-rpc', 'rest', 'websocket'],
    });
  });

  app.get('/api/releases', (_req, res) => {
    res.json({
      ok: true,
      currentVersion: APP_RELEASE_VERSION,
      releases: RELEASE_NOTES,
    });
  });

  // Agent discovery manifests (also present under public/ for static builds)
  const servePublicManifest = (
    relPath: string,
    contentType: string,
    fallback: string,
    res: express.Response
  ) => {
    const filePath = path.resolve(rootDir, 'public', relPath);
    res.setHeader('Content-Type', contentType);
    if (fs.existsSync(filePath)) {
      res.sendFile(filePath);
    } else {
      res.send(fallback);
    }
  };

  app.get('/llms.txt', (_req, res) => {
    servePublicManifest(
      'llms.txt',
      'text/markdown; charset=utf-8',
      '# Heimdal OS\nEndpoints: /api/agent-os/modules, /api/agent-os/tools, /api/mcp, /api/a2a/tasks\n',
      res
    );
  });

  app.get('/.well-known/agent.json', (_req, res) => {
    servePublicManifest(
      path.join('.well-known', 'agent.json'),
      'application/json; charset=utf-8',
      JSON.stringify({ name: 'Heimdal OS', endpoints: { mcp: '/api/mcp', a2a: '/api/a2a/tasks' } }),
      res
    );
  });

  app.get('/agents.json', (_req, res) => {
    servePublicManifest(
      'agents.json',
      'application/json; charset=utf-8',
      JSON.stringify({ name: 'Heimdal OS', discovery: { llmsTxt: '/llms.txt', a2aCard: '/.well-known/agent.json' } }),
      res
    );
  });

  // Builder OS, MCP, and A2A Protocol Routes (Supabase user session required)
  app.use('/api/agent-os', requireAuth, createAgentOsRouter());
  app.use('/api/mcp', requireAuth, createMcpRouter());
  app.use('/api/a2a', requireAuth, createA2ARouter());
  app.use('/api/privacy', createPrivacyPublicRouter());
  app.use('/api/privacy', requireAuth, createPrivacyProtectedRouter());
  app.use('/api/pilot', createPilotPublicRouter());
  app.use('/api/pilot', requireAuth, createPilotProtectedRouter());
  app.delete('/api/account', requireAuth, (req: AuthenticatedRequest, res) => {
    void handleDeleteAccountRequest(req, res);
  });

  // Protected AI Catalog & Provider Routes
  app.get('/api/agent/catalog', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    res.json(sharedProviderRegistry.getFullCatalogResponse(userId));
  });

  app.get('/api/agent/providers', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    res.json({ providers: getProvidersWithStatus(userId) });
  });

  app.get('/api/agent/voices', requireAuth, (_req, res) => {
    res.json({ voices: AGENT_VOICE_OPTIONS, model: GEMINI_LIVE_MODEL });
  });

  app.post('/api/agent/catalog/refresh', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = testLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawProvider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (rawProvider === 'openai') {
      res.status(400).json({ error: 'OpenAI API provider is not supported.' });
      return;
    }
    if (rawProvider && !VALID_PROVIDER_IDS.has(rawProvider as AgentProviderId)) {
      res.status(400).json({ error: 'Invalid provider ID.' });
      return;
    }
    const outcome = await sharedProviderRegistry.refreshCatalog(
      userId,
      rawProvider ? (rawProvider as AgentProviderId) : undefined
    );
    res.json({
      ok: true,
      refreshed: outcome.refreshed,
      catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
    });
  });

  app.post('/api/agent/providers/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (providerRaw === 'openai') {
      res.status(400).json({ ok: false, error: 'OpenAI API provider is not supported.' });
      return;
    }
    if (!VALID_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
      res.status(400).json({ ok: false, error: 'Invalid provider ID.' });
      return;
    }
    const enabled = Boolean(body.enabled);
    sharedQuotaManager.setProviderEnabled(userId, providerRaw as AgentProviderId, enabled);
    res.json({
      ok: true,
      provider: providerRaw,
      enabled,
      catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
    });
  });

  app.post('/api/agent/ollama/config', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
    const updated = setOllamaEndpointForUser(userId, rawUrl);
    if (!updated.ok) {
      res.status(400).json({ ok: false, error: updated.error });
      return;
    }
    let testResult: { ok: boolean; latencyMs: number; message: string } | undefined;
    if (updated.url) {
      await sharedProviderRegistry.refreshCatalog(userId, 'ollama');
      testResult = await testProviderConnection('ollama', undefined, userId);
    }
    res.json({
      ok: true,
      baseUrl: updated.url,
      testResult,
      catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
    });
  });

  const handleProviderTest = async (req: AuthenticatedRequest, res: express.Response) => {
    const userId = req.authUser!.userId;
    const rate = testLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ ok: false, message: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (providerRaw === 'openai') {
      res.status(400).json({
        ok: false,
        message: 'OpenAI API provider is disabled in HEIMDAL.',
      });
      return;
    }
    if (!VALID_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
      res.status(400).json({ ok: false, message: 'Invalid provider ID.' });
      return;
    }
    const model = typeof body.model === 'string' ? body.model.trim() : undefined;
    if (model && !MODEL_ID_PATTERN.test(model)) {
      res.status(400).json({ ok: false, message: 'Invalid model ID.' });
      return;
    }
    const outcome = await testProviderConnection(
      providerRaw as AgentProviderId,
      model,
      userId
    );
    res.json(outcome);
  };

  app.post('/api/agent/providers/test', requireAuth, handleProviderTest);
  app.post('/api/agent/test-connection', requireAuth, handleProviderTest);

  app.post('/api/agent/providers/key', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (providerRaw === 'openai') {
      res.status(400).json({ ok: false, error: 'OpenAI API provider is disabled in HEIMDAL.' });
      return;
    }
    if (!VALID_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
      res.status(400).json({ ok: false, error: 'Invalid provider ID.' });
      return;
    }
    const providerId = providerRaw as AgentProviderId;
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const secondaryKey = typeof body.secondaryKey === 'string' ? body.secondaryKey.trim() : '';
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';

    if (providerId === 'ollama') {
      const updated = setOllamaEndpointForUser(userId, baseUrl);
      if (!updated.ok) {
        res.status(400).json({ ok: false, error: updated.error });
        return;
      }
      setUserProviderCredential(userId, 'ollama', { baseUrl: updated.url });
      res.json({
        ok: true,
        keyPreview: updated.url,
        catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
      });
      return;
    }

    if (providerId === 'custom') {
      if (!baseUrl) {
        res.status(400).json({ ok: false, error: 'Endpoint base URL is required for Custom provider.' });
        return;
      }
      setUserProviderCredential(userId, 'custom', {
        apiKey: apiKey || undefined,
        baseUrl,
      });
      res.json({
        ok: true,
        keyPreview: baseUrl,
        catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
      });
      return;
    }

    if (!apiKey || apiKey.length < 6 || /[\r\n\s]/.test(apiKey)) {
      res.status(400).json({ ok: false, error: 'Provide a valid non-empty API key (no spaces).' });
      return;
    }
    if (providerId === 'cloudflare' && (!secondaryKey || !/^[a-zA-Z0-9_-]{8,80}$/.test(secondaryKey))) {
      res.status(400).json({
        ok: false,
        error: 'Cloudflare Workers AI requires a valid Account ID.',
      });
      return;
    }

    setUserProviderCredential(userId, providerId, {
      apiKey,
      ...(secondaryKey ? { secondaryKey } : {}),
    });
    res.json({
      ok: true,
      keyPreview: maskSecretPreview(apiKey),
      catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
    });
  });

  app.delete('/api/agent/providers/key/:providerId', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const providerRaw = String(req.params.providerId || '').trim().toLowerCase();
    if (!VALID_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
      res.status(400).json({ ok: false, error: 'Invalid provider ID.' });
      return;
    }
    const providerId = providerRaw as AgentProviderId;
    clearUserProviderCredential(userId, providerId);
    if (providerId === 'ollama') {
      setOllamaEndpointForUser(userId, '');
    }
    res.json({
      ok: true,
      catalog: sharedProviderRegistry.getFullCatalogResponse(userId),
    });
  });

  // Isolated BYOK endpoints (strictly require caller-supplied credentials; never access server process.env keys)
  app.post('/api/agent/byok/test', async (req, res) => {
    const rate = testLimiter(undefined, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ ok: false, message: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (providerRaw === 'openai' || !VALID_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
      res.status(400).json({ ok: false, message: 'Invalid or unsupported provider ID.' });
      return;
    }
    const model = typeof body.model === 'string' ? body.model.trim() : undefined;
    if (model && !MODEL_ID_PATTERN.test(model)) {
      res.status(400).json({ ok: false, message: 'Invalid model ID.' });
      return;
    }
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const secondaryKey = typeof body.secondaryKey === 'string' ? body.secondaryKey.trim() : '';
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
    const omniRouteUrl = typeof body.omniRouteUrl === 'string' ? body.omniRouteUrl.trim() : '';
    const omniRouteApiKey = typeof body.omniRouteApiKey === 'string' ? body.omniRouteApiKey.trim() : '';
    const omniRouteModel = typeof body.omniRouteModel === 'string' ? body.omniRouteModel.trim() : '';
    const outcome = await testByokProviderConnection({
      providerId: providerRaw as AgentProviderId,
      model,
      apiKey,
      secondaryKey,
      baseUrl,
      omniRouteUrl,
      omniRouteApiKey,
      omniRouteModel,
    });
    res.json(outcome);
  });

  app.post('/api/agent/byok/models', async (req, res) => {
    const rate = testLimiter(undefined, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ ok: false, error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (providerRaw === 'openai' || !VALID_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
      res.status(400).json({ ok: false, error: 'Invalid or unsupported provider ID.' });
      return;
    }
    const providerId = providerRaw as AgentProviderId;
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const secondaryKey = typeof body.secondaryKey === 'string' ? body.secondaryKey.trim() : '';
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';

    if (providerId === 'ollama' || providerId === 'custom' ? !baseUrl : !apiKey) {
      res.status(400).json({
        ok: false,
        error: 'Provide a valid API key or endpoint URL to detect available models.',
      });
      return;
    }

    try {
      const discovered = await discoverModelsForByok(providerId, {
        apiKey,
        secondaryKey,
        baseUrl,
      });
      res.json({
        ok: true,
        providerId,
        models: discovered.models,
        source: discovered.source,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      const status = httpStatusForProviderError(err);
      const code = err instanceof ProviderCallError ? err.details.code : 'unknown';
      const message = err instanceof Error ? err.message : 'Unable to detect available models.';
      res.status(status).json({ ok: false, providerId, error: message, code });
    }
  });

  app.post('/api/agent/byok/stream', async (req, res) => {
    const rate = chatLimiter(undefined, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    const validated = validateChatRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const secondaryKey = typeof body.secondaryKey === 'string' ? body.secondaryKey.trim() : '';
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
    const omniRouteUrl = typeof body.omniRouteUrl === 'string' ? body.omniRouteUrl.trim() : '';
    const omniRouteApiKey = typeof body.omniRouteApiKey === 'string' ? body.omniRouteApiKey.trim() : '';
    const omniRouteModel = typeof body.omniRouteModel === 'string' ? body.omniRouteModel.trim() : '';

    if (
      !omniRouteUrl &&
      ((validated.data.provider === 'ollama' || validated.data.provider === 'custom')
        ? !baseUrl
        : !apiKey)
    ) {
      res.status(400).json({ error: 'Plug in an NVIDIA API key or OmniRoute URL to chat.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const abortController = new AbortController();
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        abortController.abort(new DOMException('Client disconnected', 'AbortError'));
      }
    });

    const keepaliveTimer = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);
    keepaliveTimer.unref?.();

    const sendEvent = (event: string, data: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await runByokTurnStream(
        validated.data,
        { apiKey, secondaryKey, baseUrl, omniRouteUrl, omniRouteApiKey, omniRouteModel },
        {
          abortSignal: abortController.signal,
          onRoute: (routing) => sendEvent('route', routing),
          onDelta: (text) => sendEvent('delta', { text }),
          onStatus: (status) => sendEvent('status', { status }),
        }
      );
      sendEvent('result', result);
      sendEvent('done', { ok: true });
      if (!res.writableEnded) res.end();
    } catch (err) {
      const code = err instanceof ProviderCallError ? err.details.code : 'unknown';
      const message = err instanceof Error ? err.message : 'AI request failed.';
      const suggestedModel =
        code === 'timeout'
          ? getSuggestedFastModel(validated.data.provider, validated.data.model)
          : undefined;
      sendEvent('error', { error: message, code, suggestedModel });
      if (!res.writableEnded) res.end();
    } finally {
      clearInterval(keepaliveTimer);
    }
  });

  app.get('/api/agent/routing/config', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const status = getComboStatus(userId);
    const omni = resolveOmniRouteConfig(userId);
    res.json({
      ok: true,
      ...status,
      omniRouteUrl: omni.ok && omni.config ? omni.config.url : undefined,
      omniRouteModel: omni.ok && omni.config ? omni.config.model : 'heimdal-free',
    });
  });

  app.post('/api/agent/routing/config', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const omniUrl = typeof body.omniRouteUrl === 'string' ? body.omniRouteUrl.trim() : '';
    const omniKey = typeof body.omniRouteApiKey === 'string' ? body.omniRouteApiKey.trim() : '';
    const omniModel = typeof body.omniRouteModel === 'string' ? body.omniRouteModel.trim() : '';

    if (omniUrl) {
      const check = validateOmniRouteUrl(omniUrl);
      if (!check.ok) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }
      setUserProviderCredential(userId, 'custom', {
        baseUrl: omniUrl,
        apiKey: omniKey || undefined,
        secondaryKey: omniModel || 'heimdal-free',
      });
    } else if ('omniRouteUrl' in body) {
      clearUserProviderCredential(userId, 'custom');
    }

    const status = getComboStatus(userId);
    res.json({
      ok: true,
      ...status,
      omniRouteModel: omniModel || 'heimdal-free',
    });
  });

  app.post('/api/agent/route-preview', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const providerRaw =
      typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : 'nvidia';
    if (providerRaw === 'openai') {
      res.status(400).json({ ok: false, error: 'OpenAI API provider is disabled.' });
      return;
    }
    const preferredModelId =
      typeof body.model === 'string' && MODEL_ID_PATTERN.test(body.model.trim())
        ? body.model.trim()
        : undefined;
    const omniRouteUrlOverride =
      typeof body.omniRouteUrl === 'string' ? body.omniRouteUrl.trim() : undefined;
    const omniRouteModelOverride =
      typeof body.omniRouteModel === 'string' ? body.omniRouteModel.trim() : undefined;

    const plan = buildComboPlan({
      userId,
      preferredModelId,
      omniRouteUrlOverride,
      omniRouteModelOverride,
    });

    res.json({
      ok: plan.ok,
      code: plan.ok ? undefined : 'no_provider_configured',
      message: plan.error,
      explanation: plan.explanation,
      hops: plan.previews,
      omniRouteConfigured: plan.omniRouteConfigured,
      nvidiaKeyCount: plan.nvidiaKeyCount,
      alternatives: [],
    });
  });

  app.post('/api/agent/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = chatLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded. Please wait ${rate.retryAfterSec}s before sending another agent request.`,
      });
      return;
    }

    const validated = validateChatRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    validated.data.userId = userId;

    try {
      const result = await runAgentTurn(validated.data);
      res.json(result);
    } catch (err) {
      const status = httpStatusForProviderError(err);
      const message = err instanceof Error ? err.message : 'Agent request failed.';
      const code = err instanceof ProviderCallError ? err.details.code : 'unknown';
      res.status(status).json({ error: message, code });
    }
  });

  app.post('/api/agent/stream', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = chatLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }

    const validated = validateChatRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    validated.data.userId = userId;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const abortController = new AbortController();
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        abortController.abort(new DOMException('Client disconnected', 'AbortError'));
      }
    });

    const keepaliveTimer = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);
    keepaliveTimer.unref?.();

    const sendEvent = (event: string, data: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      sendEvent('step', {
        agentId: validated.data.agentId ?? 'executive',
        action: 'Analyzing context & evaluating model route',
        status: 'running',
      });

      const result = await runAgentTurnStream(validated.data, {
        abortSignal: abortController.signal,
        onStep: (step) => sendEvent('step', step),
        onRoute: (routing) => sendEvent('route', routing),
        onDelta: (text) => sendEvent('delta', { text }),
        onStatus: (status) => sendEvent('status', { status }),
      });

      sendEvent('result', result);
      sendEvent('done', { ok: true });
      if (!res.writableEnded) res.end();
    } catch (err) {
      const code = err instanceof ProviderCallError ? err.details.code : 'unknown';
      const message = err instanceof Error ? err.message : 'Agent stream failed.';
      const suggestedModel =
        code === 'timeout'
          ? getSuggestedFastModel(validated.data.provider, validated.data.model)
          : undefined;
      sendEvent('error', { error: message, code, suggestedModel });
      if (!res.writableEnded) res.end();
    } finally {
      clearInterval(keepaliveTimer);
    }
  });

  app.post('/api/agent/compare', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = chatLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawTargets = Array.isArray(body.targets) ? body.targets : [];
    if (rawTargets.length < 2 || rawTargets.length > 4) {
      res.status(400).json({ error: 'Select between 2 and 4 models to compare.' });
      return;
    }

    const targets: { providerId: AgentProviderId; modelId: string }[] = [];
    for (const item of rawTargets) {
      if (!item || typeof item !== 'object') {
        res.status(400).json({ error: 'Invalid compare target item.' });
        return;
      }
      const rec = item as Record<string, unknown>;
      const pid = typeof rec.providerId === 'string' ? rec.providerId.trim().toLowerCase() : '';
      const mid = typeof rec.modelId === 'string' ? rec.modelId.trim() : '';
      if (pid === 'openai') {
        res.status(400).json({ error: 'OpenAI API provider is disabled in HEIMDAL.' });
        return;
      }
      if (!VALID_PROVIDER_IDS.has(pid as AgentProviderId) || !MODEL_ID_PATTERN.test(mid)) {
        res.status(400).json({ error: `Invalid compare target "${pid}:${mid}".` });
        return;
      }
      targets.push({ providerId: pid as AgentProviderId, modelId: mid });
    }

    const validated = validateChatRequest({
      ...body,
      provider: targets[0].providerId,
      model: targets[0].modelId,
      routingMode: 'manual',
    });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort(new DOMException('Client disconnected', 'AbortError'));
      }
    });

    const results = await runCompareTurns({
      userId,
      targets,
      agentId: validated.data.agentId ?? 'executive',
      agentConfig: validated.data.agentConfig,
      workspaceContext: validated.data.workspaceContext,
      messages: validated.data.messages,
      abortSignal: abortController.signal,
    });

    res.json({ results });
  });

  app.get('/api/agent/usage', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const configuredMap = sharedProviderRegistry.getConfiguredMap(userId);
    res.json(sharedQuotaManager.getUsageSummary(userId, configuredMap));
  });

  app.post('/api/agent/live/ticket', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = wsTicketLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    res.json(wsTicketStore.issue(req.authUser!));
  });

  const ALLOWED_AUDIO_MIME_TYPES = new Set([
    'audio/webm',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/mp3',
    'audio/mpeg',
    'audio/ogg',
    'audio/mp4',
    'audio/aac',
    'audio/flac',
    'audio/l16',
  ]);

  app.post('/api/ai/transcribe', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = chatLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawData = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
    const cleanedData = rawData.replace(/^data:[^;]+;base64,/i, '').trim();
    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'audio/webm';
    const baseMime = rawMime.split(';')[0].trim() || 'audio/webm';
    if (!ALLOWED_AUDIO_MIME_TYPES.has(baseMime)) {
      res.status(400).json({ error: `Unsupported audio MIME type "${baseMime}".` });
      return;
    }
    if (!cleanedData || cleanedData.length > 12_000_000 || !/^[A-Za-z0-9+/=\s]+$/.test(cleanedData)) {
      res.status(400).json({ error: 'Valid audio base64Data is required (<= 12MB).' });
      return;
    }
    try {
      const out = await transcribeAudioWithGemini(cleanedData, rawMime);
      res.json(out);
    } catch (err) {
      const status = httpStatusForProviderError(err);
      const code = err instanceof ProviderCallError ? err.details.code : 'unknown';
      res.status(status).json({ error: err instanceof Error ? err.message : 'Transcription failed.', code });
    }
  });

  app.post('/api/ai/tts', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const rate = chatLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }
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
      const status = httpStatusForProviderError(err);
      const code = err instanceof ProviderCallError ? err.details.code : 'unknown';
      res.status(status).json({ error: err instanceof Error ? err.message : 'TTS synthesis failed.', code });
    }
  });

  app.use('/api/integrations', requireAuth, createIntegrationsRouter());

  app.post('/api/webhooks/n8n/:workflowId', (req, res) => {
    const expectedSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
    if (!expectedSecret && process.env.NODE_ENV === 'production') {
      res.status(503).json({ ok: false, error: 'Webhook verification secret is not configured.' });
      return;
    }
    if (expectedSecret) {
      const provided =
        typeof req.headers['x-webhook-secret'] === 'string'
          ? req.headers['x-webhook-secret'].trim()
          : '';
      const expectedBuf = Buffer.from(expectedSecret, 'utf8');
      const providedBuf = Buffer.from(provided, 'utf8');
      const match =
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf);
      if (!match) {
        res.status(401).json({ ok: false, error: 'Invalid webhook secret.' });
        return;
      }
    }
    const cleanWorkflowId = String(req.params.workflowId || '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80);
    if (!cleanWorkflowId) {
      res.status(400).json({ ok: false, error: 'Invalid workflow identifier.' });
      return;
    }
    res.json({
      ok: true,
      workflowId: cleanWorkflowId,
      receivedAt: new Date().toISOString(),
    });
  });

  app.all(['/api', '/api/*'], (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use(
    '/api',
    (
      err: { status?: number; statusCode?: number; type?: string; message?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const errStatus =
        typeof err?.status === 'number'
          ? err.status
          : typeof err?.statusCode === 'number'
          ? err.statusCode
          : undefined;
      if (err?.type === 'entity.too.large' || errStatus === 413) {
        res.status(413).json({ error: 'Request payload is too large. Reduce attachment size and retry.' });
        return;
      }
      if (
        err?.type === 'entity.parse.failed' ||
        (err instanceof SyntaxError && errStatus === 400)
      ) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const status =
        typeof errStatus === 'number' && errStatus >= 400 && errStatus < 600
          ? errStatus
          : 500;
      const message =
        status >= 500 ? 'Internal server error.' : err?.message || 'Request failed.';
      res.status(status).json({ error: message });
    }
  );

  Sentry.setupExpressErrorHandler(app);

  return { app, wsTicketStore, verifyToken: resolvedVerifier };
}

export function attachLiveWebSocketServer(
  httpServer: http.Server,
  deps: { wsTicketStore: WsTicketStore; verifyToken: TokenVerifier }
) {
  const { wsTicketStore, verifyToken } = deps;
  const liveLimiter = createDualRateLimiter(12, 24, 60_000);

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/api/agent/live',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
    verifyClient: async (info, done) => {
      if (!isOriginAllowed(info.origin, info.req)) {
        done(false, 403, 'Origin not allowed');
        return;
      }
      if (isGuestRequest(info.req)) {
        done(false, 403, 'Guest mode cannot use live voice API');
        return;
      }
      const ticket = extractWsTicketFromReq(info.req);
      let user = ticket ? wsTicketStore.consume(ticket) : null;
      if (!user) {
        const bearer = extractBearerToken(info.req.headers.authorization);
        if (bearer) {
          user = await verifyToken(bearer);
        }
      }
      if (!user || user.isAnonymous) {
        done(false, 401, 'Unauthorized');
        return;
      }
      const rate = liveLimiter(user.userId, getClientIp(info.req));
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
              'GEMINI_API_KEY is not configured on the server. Add it in server secrets to use Gemini Live Voice.',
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

  return wss;
}

async function startServer() {
  const { app, wsTicketStore, verifyToken } = buildHeimdalApp();
  const httpServer = http.createServer(app);
  const wss = attachLiveWebSocketServer(httpServer, { wsTicketStore, verifyToken });
  const pilotWss = attachPilotWebSocketServer(httpServer, {
    wsTicketStore,
    verifyToken,
    isOriginAllowed,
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
    logSupabaseConfigCheck();
  });

  const shutdown = () => {
    for (const client of wss.clients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // Ignore close errors
      }
    }
    for (const client of pilotWss.clients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // Ignore close errors
      }
    }
    pilotWss.close();
    wss.close(() => {
      httpServer.close(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (!process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Failed to start Heimdal server:', err);
    process.exit(1);
  });
}
