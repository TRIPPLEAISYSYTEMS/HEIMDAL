import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildComboPlan,
  executeComboTurn,
  isKeyCoolingDown,
  isModelCoolingDown,
  markKeyCooldown,
  NVIDIA_CHAT_COMPLETIONS_URL,
  probeComboHealth,
  recordModelTimeout,
  resetComboRouterForTests,
  validateOmniRouteUrl,
} from '../../server/ai/comboRouter';
import { RoutingKeySyncSchema } from '../../server/pilot/pilotRouter';
import { DEFAULT_AGENT_SETTINGS } from '../lib/agentProviders';
import {
  DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN,
  DEFAULT_OMNIROUTE_COMBO,
  sanitizeRoutingKeyBundle,
} from '../lib/ai/routingKeyBundle';

const ENV_KEYS = [
  'NVIDIA_API_KEY',
  'NVIDIA_API_KEY_2',
  'NVIDIA_API_KEY_3',
  'NVIDIA_API_KEYS',
  'OMNIROUTE_BASE_URL',
  'OMNIROUTE_API_KEY',
  'OMNIROUTE_MODEL',
  'ALLOW_LOCAL_AI',
] as const;

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  resetComboRouterForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe('OpenUltron-style Combo Router (heimdal-free)', () => {
  it('validates OmniRoute URLs with SSRF protection', () => {
    process.env.ALLOW_LOCAL_AI = 'false';
    expect(validateOmniRouteUrl('https://router.example.com/v1').ok).toBe(true);
    const normalized = validateOmniRouteUrl('https://router.example.com');
    expect(normalized.ok && normalized.targetUrl).toBe(
      'https://router.example.com/v1/chat/completions'
    );
    expect(validateOmniRouteUrl('http://127.0.0.1:20128/v1').ok).toBe(false);
    expect(validateOmniRouteUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(validateOmniRouteUrl('file:///etc/passwd').ok).toBe(false);

    process.env.ALLOW_LOCAL_AI = 'true';
    const localOk = validateOmniRouteUrl('http://127.0.0.1:20128/v1');
    expect(localOk.ok && localOk.targetUrl).toBe(
      'http://127.0.0.1:20128/v1/chat/completions'
    );
  });

  it('orders OmniRoute first, then healthy NVIDIA keys, then fast fallback models', () => {
    process.env.ALLOW_LOCAL_AI = 'true';
    process.env.OMNIROUTE_BASE_URL = 'http://127.0.0.1:20128/v1';
    process.env.NVIDIA_API_KEY = 'nvapi-key-1';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-key-2';

    const plan = buildComboPlan({ preferredModelId: 'nvidia/nemotron-3-ultra-550b-a55b' });
    expect(plan.ok).toBe(true);
    expect(plan.omniRouteConfigured).toBe(true);
    expect(plan.nvidiaKeyCount).toBe(2);
    expect(plan.hops[0].kind).toBe('omniroute');
    expect(plan.hops[0].modelId).toBe(DEFAULT_OMNIROUTE_COMBO);
    expect(plan.hops[1].kind).toBe('nvidia');
    expect(plan.hops[1].modelId).toBe('nvidia/nemotron-3-ultra-550b-a55b');
    expect(
      plan.hops.some((h) => h.modelId === DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN[0])
    ).toBe(true);
  });

  it('skips cooling-down keys and defers stalled models immediately', () => {
    process.env.NVIDIA_API_KEY = 'nvapi-cool';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-fresh';
    markKeyCooldown('nvapi-cool', 'rate_limited', 60_000);
    recordModelTimeout('nvidia/nemotron-3.5-lightning-30b-a3b');

    expect(isKeyCoolingDown('nvapi-cool')).toBe(true);
    expect(isKeyCoolingDown('nvapi-fresh')).toBe(false);
    expect(isModelCoolingDown('nvidia/nemotron-3.5-lightning-30b-a3b')).toBe(true);

    const plan = buildComboPlan({});
    expect(plan.ok).toBe(true);
    expect(plan.hops[0].apiKey).toBe('nvapi-fresh');
    expect(plan.hops[0].modelId).toBe('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning');
  });

  it('fails over instantaneously across NVIDIA backup keys on 429 and timeout without sharing abort signals', async () => {
    process.env.NVIDIA_API_KEY = 'nvapi-stalled-1';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-healthy-2';

    const seenSignals: AbortSignal[] = [];
    const seenAuth: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      expect(url).toBe(NVIDIA_CHAT_COMPLETIONS_URL);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      seenAuth.push(headers.Authorization || '');
      if (init?.signal) seenSignals.push(init.signal);

      if (seenAuth.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'Rate limited' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        'data: {"choices":[{"delta":{"content":"Fast reply"}}]}\n\ndata: [DONE]\n\n',
        {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }
      );
    });

    const deltas: string[] = [];
    const statuses: string[] = [];
    const res = await executeComboTurn({
      systemInstruction: 'Be concise.',
      messages: [{ id: 'm1', role: 'user', text: 'Hi' }],
      agentConfig: DEFAULT_AGENT_SETTINGS,
      supportsTools: false,
      supportsVision: false,
      streamMode: true,
      onDelta: (t) => deltas.push(t),
      onStatus: (s) => statuses.push(s),
    });

    expect(res.replyText).toBe('Fast reply');
    expect(res.fallbackUsed).toBe(true);
    expect(deltas.join('')).toBe('Fast reply');
    expect(seenSignals.length).toBe(2);
    // Crucial: each hop gets its own isolated AbortSignal!
    expect(seenSignals[0]).not.toBe(seenSignals[1]);
    expect(statuses.some((s) => s.includes('Switching to'))).toBe(true);
  });

  it('probes all backup NVIDIA keys and optional OmniRoute concurrently', async () => {
    process.env.ALLOW_LOCAL_AI = 'true';
    process.env.OMNIROUTE_BASE_URL = 'http://127.0.0.1:20128/v1';
    process.env.NVIDIA_API_KEY = 'nvapi-1';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-2';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const outcome = await probeComboHealth({ modelId: 'nvidia/nemotron-3.5-lightning-30b-a3b' });
    expect(outcome.ok).toBe(true);
    expect(outcome.totalKeys).toBe(2);
    expect(outcome.healthyKeys).toBe(2);
    expect(outcome.results).toHaveLength(3); // OmniRoute + 2 NVIDIA keys
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('enforces strict routing-only schema on PC-to-phone key sync (blocks personal secrets)', () => {
    const valid = RoutingKeySyncSchema.safeParse({
      nvidiaApiKeys: ['nvapi-abc', 'nvapi-def'],
      omniRouteUrl: 'https://omni.example.com/v1',
      omniRouteModel: 'heimdal-free',
    });
    expect(valid.success).toBe(true);

    const leakedSecret = RoutingKeySyncSchema.safeParse({
      nvidiaApiKeys: ['nvapi-abc'],
      stripeSecretKey: 'sk_live_nope',
    });
    expect(leakedSecret.success).toBe(false);

    const sanitized = sanitizeRoutingKeyBundle({
      nvidiaApiKeys: 'nvapi-a, nvapi-b\nnvapi-a',
      omniRouteModel: 'heimdal-free',
    });
    expect(sanitized.nvidiaApiKeys).toEqual(['nvapi-a', 'nvapi-b']);
  });
});
