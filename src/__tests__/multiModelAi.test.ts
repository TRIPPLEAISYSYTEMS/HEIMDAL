import http from 'http';
import { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import {
  attachLiveWebSocketServer,
  buildHeimdalApp,
} from '../../server';
import {
  getSuggestedFastModel,
  runAgentTurn,
  runAgentTurnStream,
  runByokTurnStream,
  runCompareTurns,
  validateChatRequest,
} from '../../server/agentService';
import { buildAgentSystemInstruction } from '../../server/agentTools';
import {
  createDualRateLimiter,
  WsTicketStore,
} from '../../server/ai/authMiddleware';
import { shouldAttemptRetrySameModel } from '../../server/ai/fallbackPolicy';
import { selectRoutePlan } from '../../server/ai/modelRouter';
import { ProviderCallError } from '../../server/ai/providerErrors';
import { sharedProviderRegistry } from '../../server/ai/providerRegistry';
import { validateOllamaEndpointUrl } from '../../server/ai/providers/ollamaProvider';
import { sharedQuotaManager } from '../../server/ai/quotaManager';
import {
  AGENT_PROVIDERS,
  DEFAULT_AGENT_SETTINGS,
  EXTERNAL_AI_SHORTCUTS,
} from '../lib/agentProviders';
import { sanitizeAgentSettings } from '../lib/workspaceSync';

const ENV_KEYS = [
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY',
  'CEREBRAS_API_KEY',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_ACCOUNT_ID',
  'ANTHROPIC_API_KEY',
  'DEEPSEEK_API_KEY',
  'NVIDIA_API_KEY',
  'OLLAMA_BASE_URL',
  'ALLOW_LOCAL_AI',
] as const;

let savedEnv: Record<string, string | undefined> = {};

function clearAiEnvVars() {
  for (const k of ENV_KEYS) {
    delete process.env[k];
  }
}

beforeEach(() => {
  savedEnv = {};
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
  }
  clearAiEnvVars();
  sharedProviderRegistry.resetForTests();
  sharedQuotaManager.resetForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = savedEnv[k];
    }
  }
});

describe('Multi-Model AI Registry, Policy & Sanitization', () => {
  it('excludes OpenAI API completely and separates consumer Web shortcuts', () => {
    expect(AGENT_PROVIDERS.some((p) => (p.id as string) === 'openai')).toBe(false);
    expect(EXTERNAL_AI_SHORTCUTS.map((s) => s.url)).toEqual([
      'https://chatgpt.com/',
      'https://gemini.google.com/',
      'https://claude.ai/',
    ]);

    const openaiReq = validateChatRequest({
      provider: 'openai',
      model: 'gpt-4o',
      messages: [{ id: 'm1', role: 'user', text: 'hello' }],
    });
    expect(openaiReq.ok).toBe(false);
    if (!openaiReq.ok) {
      expect(openaiReq.error).toContain('OpenAI API provider is disabled');
    }

    // Legacy persisted settings with provider: 'openai' migrate safely to gemini
    const migrated = sanitizeAgentSettings({ provider: 'openai', model: 'gpt-4o' });
    expect(migrated.provider).toBe('gemini');
    expect(migrated.model).toBe(DEFAULT_AGENT_SETTINGS.model);
  });

  it('refuses routing cleanly when zero providers are configured', () => {
    const plan = selectRoutePlan({
      mode: 'auto_free',
      taskProfile: 'general',
      preferredProviderId: 'gemini',
      preferredModelId: 'gemini-4-hydrogen',
      requiresVision: false,
      catalog: sharedProviderRegistry.getCatalogEntries('user-1'),
      quotaManager: sharedQuotaManager,
      userId: 'user-1',
    });

    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.code).toBe('no_provider_configured');
      expect(plan.alternatives).toHaveLength(0);
    }
  });

  it('never silently selects paid or unknown models in Auto Free or default $0 Auto Best', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'; // paid
    process.env.NVIDIA_API_KEY = 'nvapi-test'; // free_limited (wait: check paid/unknown)
    process.env.DEEPSEEK_API_KEY = 'sk-ds-test'; // paid

    const catalog = sharedProviderRegistry.getCatalogEntries('user-1');

    const freePlan = selectRoutePlan({
      mode: 'auto_free',
      taskProfile: 'general',
      preferredProviderId: 'anthropic',
      preferredModelId: 'claude-3-7-sonnet-latest',
      requiresVision: false,
      catalog,
      quotaManager: sharedQuotaManager,
      userId: 'user-1',
    });
    expect(freePlan.ok).toBe(false);
    if (!freePlan.ok) {
      expect(freePlan.code).toBe('no_free_model_available');
    }

    const bestFreeCapPlan = selectRoutePlan({
      mode: 'auto_best',
      taskProfile: 'coding',
      preferredProviderId: 'anthropic',
      preferredModelId: 'claude-3-7-sonnet-latest',
      allowPaidFallback: false,
      requiresVision: false,
      catalog,
      quotaManager: sharedQuotaManager,
      userId: 'user-1',
    });
    expect(bestFreeCapPlan.ok).toBe(false);

    const bestPaidOptInPlan = selectRoutePlan({
      mode: 'auto_best',
      taskProfile: 'coding',
      preferredProviderId: 'anthropic',
      preferredModelId: 'claude-3-7-sonnet-latest',
      allowPaidFallback: true,
      costCeilingUsd: 5,
      requiresVision: false,
      catalog,
      quotaManager: sharedQuotaManager,
      userId: 'user-1',
    });
    expect(bestPaidOptInPlan.ok).toBe(true);
  });

  it('rejects unsupported vision attachments in Manual mode and filters to vision models in Auto Free', () => {
    process.env.GROQ_API_KEY = 'gsk_test';
    process.env.GEMINI_API_KEY = 'AIzaTest';

    const catalog = sharedProviderRegistry.getCatalogEntries('user-1');

    // Manual Groq Llama (non-vision) must fail pre-dispatch
    const manualVision = selectRoutePlan({
      mode: 'manual',
      taskProfile: 'general',
      preferredProviderId: 'groq',
      preferredModelId: 'llama-3.3-70b-versatile',
      requiresVision: true,
      catalog,
      quotaManager: sharedQuotaManager,
      userId: 'user-1',
    });
    expect(manualVision.ok).toBe(false);
    if (!manualVision.ok) {
      expect(manualVision.code).toBe('unsupported_capability');
    }

    // Auto Free selects Gemini vision-capable model
    const autoVision = selectRoutePlan({
      mode: 'auto_free',
      taskProfile: 'vision',
      preferredProviderId: 'groq',
      preferredModelId: 'llama-3.3-70b-versatile',
      requiresVision: true,
      catalog,
      quotaManager: sharedQuotaManager,
      userId: 'user-1',
    });
    expect(autoVision.ok).toBe(true);
    if (autoVision.ok) {
      expect(autoVision.explanation.selectedProviderId).toBe('gemini');
      expect(autoVision.candidates.every((c) => c.model.supportsVision)).toBe(true);
    }
  });

  it('validates Ollama endpoint SSRF safety rules', () => {
    process.env.ALLOW_LOCAL_AI = 'false';
    expect(validateOllamaEndpointUrl('http://127.0.0.1:11434').ok).toBe(true);
    expect(validateOllamaEndpointUrl('https://ollama.my-tailscale.ts.net').ok).toBe(true);
    expect(validateOllamaEndpointUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(validateOllamaEndpointUrl('http://example.com:11434').ok).toBe(false);
    expect(validateOllamaEndpointUrl('https://user:pass@ollama.my-tailscale.ts.net').ok).toBe(false);
    expect(validateOllamaEndpointUrl('http://192.168.1.25:11434').ok).toBe(false);

    process.env.ALLOW_LOCAL_AI = 'true';
    expect(validateOllamaEndpointUrl('http://192.168.1.25:11434').ok).toBe(true);
  });
});

describe('Multi-Model Runtime Fallback, Streaming, Compare & Quota', () => {
  it('handles auth failures without repeating failed auth provider and falls back to next verified free provider', async () => {
    process.env.GROQ_API_KEY = 'gsk_invalid';
    process.env.CEREBRAS_API_KEY = 'csk_valid';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('groq.com')) {
        return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('cerebras.ai')) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Cerebras backup reply' } }],
            usage: { prompt_tokens: 12, completion_tokens: 8 },
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'x-ratelimit-remaining-requests': '99',
              'x-ratelimit-remaining-tokens': '50000',
            },
          }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const result = await runAgentTurn({
      userId: 'user-auth-fallback',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      routingMode: 'auto_free',
      taskProfile: 'fast',
      agentId: 'executive',
      agentConfig: DEFAULT_AGENT_SETTINGS,
      workspaceContext: {},
      messages: [{ id: 'm1', role: 'user', text: 'Quick ping' }],
    });

    expect(result.replyText).toBe('Cerebras backup reply');
    expect(result.providerUsed).toBe('cerebras');
    expect(result.routing?.fallbackUsed).toBe(true);
    expect(result.routing?.fallbackFrom?.providerId).toBe('groq');
    expect(result.routing?.fallbackFrom?.errorCode).toBe('auth_failed');
    expect(sharedQuotaManager.hasAuthFailure('groq')).toBe(true);

    // Subsequent Auto Free call skips groq immediately without making another network request to groq
    const callCountBefore = fetchSpy.mock.calls.length;
    await runAgentTurn({
      userId: 'user-auth-fallback',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      routingMode: 'auto_free',
      taskProfile: 'fast',
      agentId: 'executive',
      agentConfig: DEFAULT_AGENT_SETTINGS,
      workspaceContext: {},
      messages: [{ id: 'm2', role: 'user', text: 'Second ping' }],
    });
    const newCalls = fetchSpy.mock.calls.slice(callCountBefore);
    expect(newCalls.some((c) => String(c[0]).includes('groq.com'))).toBe(false);

    // Provider headers should update quota confidence to provider_reported
    const cerebrasSnap = sharedQuotaManager.getQuotaSnapshot('cerebras', true);
    expect(cerebrasSnap.source).toBe('provider_reported');
    expect(cerebrasSnap.remainingRequests).toBe(99);
  });

  it('fails loudly in Manual mode when rate-limited and offers alternatives without silent switch', async () => {
    process.env.GROQ_API_KEY = 'gsk_limited';
    process.env.CEREBRAS_API_KEY = 'csk_backup';

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Rate limit exceeded' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'retry-after': '12' },
      })
    );

    await expect(
      runAgentTurn({
        userId: 'user-manual',
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        routingMode: 'manual',
        taskProfile: 'general',
        agentId: 'executive',
        agentConfig: DEFAULT_AGENT_SETTINGS,
        workspaceContext: {},
        messages: [{ id: 'm1', role: 'user', text: 'Hello' }],
      })
    ).rejects.toThrow(/rate-limited|cooldown/i);

    const preview = selectRoutePlan({
      mode: 'manual',
      taskProfile: 'general',
      preferredProviderId: 'groq',
      preferredModelId: 'llama-3.3-70b-versatile',
      requiresVision: false,
      catalog: sharedProviderRegistry.getCatalogEntries('user-manual'),
      quotaManager: sharedQuotaManager,
      userId: 'user-manual',
    });
    expect(preview.ok).toBe(false);
    if (!preview.ok) {
      expect(preview.code).toBe('manual_model_unavailable');
      expect(preview.alternatives.some((a) => a.providerId === 'cerebras')).toBe(true);
    }
  });

  it('marks 404 model unavailable and runs safely in text-only mode when tools are unsupported', async () => {
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
    process.env.CLOUDFLARE_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
    process.env.CEREBRAS_API_KEY = 'csk_test';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('cerebras.ai')) {
        return new Response(JSON.stringify({ error: { message: 'Model not found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('api.cloudflare.com')) {
        return new Response(
          JSON.stringify({ result: { response: 'Cloudflare text reply' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const res = await runAgentTurn({
      userId: 'user-404',
      provider: 'cerebras',
      model: 'llama-3.3-70b',
      routingMode: 'auto_free',
      taskProfile: 'fast',
      agentId: 'executive',
      agentConfig: DEFAULT_AGENT_SETTINGS,
      workspaceContext: {},
      messages: [{ id: 'm1', role: 'user', text: 'Summarize status' }],
    });

    expect(res.providerUsed).toBe('cloudflare');
    expect(res.toolsDisabledReason).toContain('text-only');
    const cerebrasModels = sharedProviderRegistry.getModelsForProvider('cerebras');
    expect(cerebrasModels.some((m) => !m.isAvailable)).toBe(true);
  });

  it('parses genuine upstream SSE streams, supports abort, and blocks silent fallback after delta chunks', async () => {
    process.env.GROQ_API_KEY = 'gsk_stream';
    process.env.CEREBRAS_API_KEY = 'csk_backup';

    const encoder = new TextEncoder();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('groq.com')) {
        let pulls = 0;
        const stream = new ReadableStream({
          pull(controller) {
            pulls += 1;
            if (pulls === 1) {
              controller.enqueue(
                encoder.encode('data: {"choices":[{"delta":{"content":"First "}}]}\n\n')
              );
            } else {
              controller.error(new Error('Upstream socket drop mid-stream'));
            }
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Should never run' } }] }), {
        status: 200,
      });
    });

    const deltas: string[] = [];
    await expect(
      runAgentTurnStream(
        {
          userId: 'user-stream',
          provider: 'groq',
          model: 'llama-3.3-70b-versatile',
          routingMode: 'auto_free',
          taskProfile: 'fast',
          agentId: 'executive',
          agentConfig: DEFAULT_AGENT_SETTINGS,
          workspaceContext: {},
          messages: [{ id: 'm1', role: 'user', text: 'Stream test' }],
        },
        {
          onDelta: (chunk) => deltas.push(chunk),
        }
      )
    ).rejects.toThrow();

    expect(deltas).toEqual(['First ']);

    // Test clean cancellation via AbortController
    const abortController = new AbortController();
    abortController.abort();
    await expect(
      runAgentTurnStream(
        {
          userId: 'user-stream',
          provider: 'groq',
          model: 'llama-3.3-70b-versatile',
          routingMode: 'auto_free',
          taskProfile: 'fast',
          agentId: 'executive',
          agentConfig: DEFAULT_AGENT_SETTINGS,
          workspaceContext: {},
          messages: [{ id: 'm1', role: 'user', text: 'Cancel test' }],
        },
        {
          abortSignal: abortController.signal,
        }
      )
    ).rejects.toBeInstanceOf(ProviderCallError);
  });

  it('executes Compare mode concurrently and isolates failing providers', async () => {
    process.env.GROQ_API_KEY = 'gsk_cmp';
    process.env.CEREBRAS_API_KEY = 'csk_cmp';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('groq.com')) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Groq compare answer' } }],
            usage: { prompt_tokens: 10, completion_tokens: 6 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('cerebras.ai')) {
        return new Response(JSON.stringify({ error: { message: 'Temporary overload' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    const results = await runCompareTurns({
      userId: 'user-cmp',
      targets: [
        { providerId: 'groq', modelId: 'llama-3.3-70b-versatile' },
        { providerId: 'cerebras', modelId: 'llama-3.3-70b' },
      ],
      agentId: 'executive',
      agentConfig: DEFAULT_AGENT_SETTINGS,
      workspaceContext: {},
      messages: [{ id: 'm1', role: 'user', text: 'Compare outputs' }],
    });

    expect(results).toHaveLength(2);
    expect(results[0].ok).toBe(true);
    expect(results[0].replyText).toBe('Groq compare answer');
    expect(results[1].ok).toBe(false);
    expect(results[1].error).toContain('Temporary overload');
  });
});

describe('HTTP Auth, Guest Enforcement, Rate Limiting, Isolation & Live WebSocket Auth', () => {
  it('enforces Supabase JWT auth, rejects guest mode, isolates per-user state, and verifies WS tickets', async () => {
    process.env.GROQ_API_KEY = 'gsk_http';
    const { app, wsTicketStore, verifyToken } = buildHeimdalApp({
      verifyToken: async (token) => {
        if (token === 'token-alice') {
          return {
            userId: 'alice-uuid',
            email: 'alice@example.com',
            isAnonymous: false,
            authMethod: 'supabase_jwt',
          };
        }
        if (token === 'token-bob') {
          return {
            userId: 'bob-uuid',
            email: 'bob@example.com',
            isAnonymous: false,
            authMethod: 'supabase_jwt',
          };
        }
        if (token === 'token-anon') {
          return {
            userId: 'anon-uuid',
            isAnonymous: true,
            authMethod: 'supabase_jwt',
          };
        }
        return null;
      },
    });

    const server = http.createServer(app);
    const wss = attachLiveWebSocketServer(server, { wsTicketStore, verifyToken });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsUrl = `ws://127.0.0.1:${port}/api/agent/live`;

    try {
      // 1. Unauthenticated requests rejected with 401
      const unauthCatalog = await fetch(`${baseUrl}/api/agent/catalog`);
      expect(unauthCatalog.status).toBe(401);

      const unauthChat = await fetch(`${baseUrl}/api/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ id: '1', role: 'user', text: 'hi' }] }),
      });
      expect(unauthChat.status).toBe(401);

      // 2. Guest mode rejected with 403 even if anonymous header present
      const guestRes = await fetch(`${baseUrl}/api/agent/catalog`, {
        headers: { 'X-Heimdal-Guest': 'true' },
      });
      expect(guestRes.status).toBe(403);

      const anonBearerRes = await fetch(`${baseUrl}/api/agent/catalog`, {
        headers: { Authorization: 'Bearer token-anon' },
      });
      expect(anonBearerRes.status).toBe(403);

      // 3. OpenAI rejected explicitly even when authenticated
      const openaiHttp = await fetch(`${baseUrl}/api/agent/providers/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-alice',
        },
        body: JSON.stringify({ provider: 'openai', model: 'gpt-4o' }),
      });
      expect(openaiHttp.status).toBe(400);

      // 4. Per-user provider toggle isolation (Alice disables Groq, Bob still sees Groq enabled)
      const aliceToggle = await fetch(`${baseUrl}/api/agent/providers/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-alice',
        },
        body: JSON.stringify({ provider: 'groq', enabled: false }),
      });
      expect(aliceToggle.status).toBe(200);
      const aliceData = (await aliceToggle.json()) as {
        catalog: { providers: { id: string; enabled: boolean }[] };
      };
      expect(aliceData.catalog.providers.find((p) => p.id === 'groq')?.enabled).toBe(false);

      const bobCatalog = await fetch(`${baseUrl}/api/agent/catalog`, {
        headers: { Authorization: 'Bearer token-bob' },
      });
      expect(bobCatalog.status).toBe(200);
      const bobData = (await bobCatalog.json()) as {
        providers: { id: string; enabled: boolean }[];
      };
      expect(bobData.providers.find((p) => p.id === 'groq')?.enabled).toBe(true);

      // 5. WebSocket /api/agent/live rejects unauthenticated connection, accepts issued single-use ticket
      const unauthWsStatus = await new Promise<number>((resolve) => {
        const ws = new WebSocket(wsUrl);
        ws.on('unexpected-response', (_req, res) => {
          resolve(res.statusCode ?? 0);
        });
        ws.on('open', () => {
          ws.close();
          resolve(200);
        });
        ws.on('error', () => {
          // Handled via unexpected-response
        });
      });
      expect(unauthWsStatus).toBe(401);

      const ticketRes = await fetch(`${baseUrl}/api/agent/live/ticket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-alice',
        },
        body: '{}',
      });
      expect(ticketRes.status).toBe(200);
      const { ticket } = (await ticketRes.json()) as { ticket: string };
      expect(ticket).toBeTruthy();

      const validWsOpened = await new Promise<boolean>((resolve) => {
        const ws = new WebSocket(`${wsUrl}?ticket=${encodeURIComponent(ticket)}`);
        ws.on('open', () => {
          ws.close();
          resolve(true);
        });
        ws.on('unexpected-response', () => resolve(false));
        ws.on('error', () => resolve(false));
      });
      expect(validWsOpened).toBe(true);

      // Reusing same single-use ticket must be rejected (401)
      const replayWsStatus = await new Promise<number>((resolve) => {
        const ws = new WebSocket(`${wsUrl}?ticket=${encodeURIComponent(ticket)}`);
        ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
        ws.on('open', () => {
          ws.close();
          resolve(200);
        });
        ws.on('error', () => {});
      });
      expect(replayWsStatus).toBe(401);
    } finally {
      for (const client of wss.clients) {
        client.close();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('enforces dual per-user + per-IP rate limiting and single-use ticket TTL', () => {
    const limiter = createDualRateLimiter(2, 5, 60_000);
    expect(limiter('u1', '1.1.1.1').allowed).toBe(true);
    expect(limiter('u1', '1.1.1.2').allowed).toBe(true);
    // 3rd request for u1 blocked even from different IP
    expect(limiter('u1', '1.1.1.3').allowed).toBe(false);
    // Different user on same IP allowed up to per-IP cap
    expect(limiter('u2', '1.1.1.1').allowed).toBe(true);

    const store = new WsTicketStore(10_000);
    const { ticket } = store.issue({
      userId: 'u1',
      isAnonymous: false,
      authMethod: 'supabase_jwt',
    });
    expect(store.consume(ticket)?.userId).toBe('u1');
    expect(store.consume(ticket)).toBeNull();
  });

  it('uses compact prompts on conversational BYOK turns and omits stream_options with Accept: text/event-stream for NVIDIA', async () => {
    const hugeWorkspace = {
      tasks: Array.from({ length: 120 }, (_, i) => ({
        id: `t_${i}`,
        title: `Task number ${i} with lots of filler text to inflate payload size significantly`,
      })),
    };
    const compactPrompt = buildAgentSystemInstruction(
      DEFAULT_AGENT_SETTINGS,
      hugeWorkspace,
      false,
      'Respond directly.',
      { supportsTools: false, userQuery: 'HI' }
    );
    expect(compactPrompt.length).toBeLessThan(1500);
    expect(compactPrompt).not.toContain('Task number 0');

    const workspacePrompt = buildAgentSystemInstruction(
      DEFAULT_AGENT_SETTINGS,
      hugeWorkspace,
      false,
      'Respond directly.',
      { supportsTools: false, userQuery: 'Summarize my open tasks today' }
    );
    expect(workspacePrompt).toContain('Task number 0');

    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};
    const encoder = new TextEncoder();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"reasoning":"checking..."}}]}\n\n')
          );
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"content":"Hey!"}}]}\n\n')
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    const statuses: string[] = [];
    const deltas: string[] = [];
    const result = await runByokTurnStream(
      {
        provider: 'nvidia',
        model: 'google/gemma-3-4b-it',
        routingMode: 'manual',
        taskProfile: 'general',
        agentConfig: { ...DEFAULT_AGENT_SETTINGS, reasoningDepth: 'fast' },
        workspaceContext: hugeWorkspace,
        messages: [{ id: 'm1', role: 'user', text: 'HI' }],
      },
      { apiKey: 'nvapi-test-key' },
      {
        onStatus: (s) => statuses.push(s),
        onDelta: (d) => deltas.push(d),
      }
    );

    expect(result.replyText).toBe('Hey!');
    expect(deltas.join('')).toBe('Hey!');
    expect(statuses.some((s) => /thinking/i.test(s))).toBe(true);
    expect(capturedHeaders.Accept).toBe('text/event-stream');
    expect(capturedBody.stream_options).toBeUndefined();
    expect(capturedBody.max_tokens).toBe(1024);
  });

  it('handles JSON response when streaming is requested and skips same-model retry on timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Non-SSE JSON reply' } }],
          usage: { prompt_tokens: 10, completion_tokens: 4 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const deltas: string[] = [];
    const res = await runByokTurnStream(
      {
        provider: 'nvidia',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        routingMode: 'manual',
        taskProfile: 'fast',
        agentConfig: DEFAULT_AGENT_SETTINGS,
        workspaceContext: {},
        messages: [{ id: 'm1', role: 'user', text: 'hello' }],
      },
      { apiKey: 'nvapi-test-key' },
      { onDelta: (d) => deltas.push(d) }
    );
    expect(res.replyText).toBe('Non-SSE JSON reply');
    expect(deltas).toEqual(['Non-SSE JSON reply']);

    expect(
      shouldAttemptRetrySameModel(
        { providerId: 'nvidia', code: 'timeout', retryable: true, message: 'timed out' },
        0
      )
    ).toBe(false);
    expect(getSuggestedFastModel('nvidia', 'google/gemma-3-4b-it')).toBe(
      'nvidia/nemotron-3.5-lightning-30b-a3b'
    );
  });

  it('penalizes timed-out models and favors faster latency models in auto routing', () => {
    sharedQuotaManager.recordModelSuccess('groq', 'llama-3.1-8b-instant', 320);
    sharedQuotaManager.recordModelTimeout('groq', 'llama-3.3-70b-versatile', 60_000);
    process.env.GROQ_API_KEY = 'gsk_speed_test';

    const plan = selectRoutePlan({
      mode: 'auto_free',
      taskProfile: 'general',
      preferredProviderId: 'groq',
      preferredModelId: 'llama-3.3-70b-versatile',
      requiresVision: false,
      catalog: sharedProviderRegistry.getCatalogEntries('user-speed'),
      quotaManager: sharedQuotaManager,
      userId: 'user-speed',
    });

    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.candidates[0].model.modelId).toBe('llama-3.1-8b-instant');
    }
  });
});
