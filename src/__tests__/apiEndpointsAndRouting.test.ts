import http from 'http';
import { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHeimdalApp } from '../../server';
import { WsTicketStore } from '../../server/ai/authMiddleware';
import { sharedProviderRegistry } from '../../server/ai/providerRegistry';
import { sharedQuotaManager } from '../../server/ai/quotaManager';
import { setOllamaEndpointForUser } from '../../server/ai/providers/ollamaProvider';
import {
  AGENT_PROVIDERS,
  normalizeAgentBaseUrl,
  resolveAgentApiUrl,
  resolveAgentWsUrl,
  setRuntimeAgentBaseUrl,
} from '../lib/agentProviders';

const TEST_ENV_KEYS = [
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY',
  'CEREBRAS_API_KEY',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_ACCOUNT_ID',
  'HUGGINGFACE_API_KEY',
  'ANTHROPIC_API_KEY',
  'DEEPSEEK_API_KEY',
  'NVIDIA_API_KEY',
  'QWEN_API_KEY',
  'MISTRAL_API_KEY',
  'TOGETHER_API_KEY',
  'XAI_API_KEY',
  'FIREWORKS_API_KEY',
  'OLLAMA_BASE_URL',
  'CUSTOM_AI_BASE_URL',
  'CUSTOM_AI_API_KEY',
  'ALLOW_LOCAL_AI',
  'GITHUB_TOKEN',
  'TELEGRAM_BOT_TOKEN',
  'WHATSAPP_BUSINESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'N8N_WEBHOOK_BASE_URL',
  'N8N_WEBHOOK_SECRET',
  'VITE_GOOGLE_CLIENT_ID',
  'VITE_SUPABASE_URL',
] as const;

let savedEnv: Record<string, string | undefined> = {};
const nativeFetch = globalThis.fetch.bind(globalThis);

function clearTestEnv() {
  for (const k of TEST_ENV_KEYS) {
    delete process.env[k];
  }
}

async function startTestServer() {
  const built = buildHeimdalApp();
  const server = http.createServer(built.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    server,
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

beforeEach(() => {
  savedEnv = {};
  for (const k of TEST_ENV_KEYS) {
    savedEnv[k] = process.env[k];
  }
  clearTestEnv();
  sharedProviderRegistry.resetForTests();
  sharedQuotaManager.resetForTests();
  setRuntimeAgentBaseUrl('');
});

afterEach(() => {
  vi.restoreAllMocks();
  globalThis.fetch = nativeFetch;
  setRuntimeAgentBaseUrl('');
  for (const k of TEST_ENV_KEYS) {
    if (savedEnv[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = savedEnv[k];
    }
  }
});

describe('API Key Endpoints, Routing & Discovery Verification', () => {
  it('serves discovery manifests, health endpoint, and JSON 404 for unknown /api routes', async () => {
    const srv = await startTestServer();
    try {
      const health = await nativeFetch(`${srv.baseUrl}/api/health`);
      expect(health.status).toBe(200);
      const healthJson = (await health.json()) as { ok: boolean; agentProtocols: string[] };
      expect(healthJson.ok).toBe(true);
      expect(healthJson.agentProtocols).toContain('mcp');

      const llms = await nativeFetch(`${srv.baseUrl}/llms.txt`);
      expect(llms.status).toBe(200);
      expect(llms.headers.get('content-type')).toContain('text/markdown');
      expect(await llms.text()).toContain('Autonomous Agent Pass');

      const agentsJson = await nativeFetch(`${srv.baseUrl}/agents.json`);
      expect(agentsJson.status).toBe(200);
      expect(agentsJson.headers.get('content-type')).toContain('application/json');

      const card = await nativeFetch(`${srv.baseUrl}/.well-known/agent.json`);
      expect(card.status).toBe(200);
      expect(card.headers.get('content-type')).toContain('application/json');

      const missingRootApi = await nativeFetch(`${srv.baseUrl}/api`);
      expect(missingRootApi.status).toBe(404);
      expect((await missingRootApi.json()) as { error: string }).toEqual({
        error: 'API route not found.',
      });

      const missingSubApi = await nativeFetch(`${srv.baseUrl}/api/nonexistent/route`);
      expect(missingSubApi.status).toBe(404);
      expect((await missingSubApi.json()) as { error: string }).toEqual({
        error: 'API route not found.',
      });
    } finally {
      await srv.close();
    }
  });

  it('normalizes CORS same-origin checks with reverse-proxy ports and blocks untrusted origins', async () => {
    const srv = await startTestServer();
    try {
      const sameOriginWithPort443 = await nativeFetch(`${srv.baseUrl}/api/health`, {
        headers: {
          Origin: 'https://ais-dev.example.run.app',
          'X-Forwarded-Host': 'ais-dev.example.run.app:443',
        },
      });
      expect(sameOriginWithPort443.status).toBe(200);
      expect(sameOriginWithPort443.headers.get('access-control-allow-origin')).toBe(
        'https://ais-dev.example.run.app'
      );

      const disallowed = await nativeFetch(`${srv.baseUrl}/api/health`, {
        headers: {
          Origin: 'https://evil-untrusted-origin.example',
          Host: 'ais-dev.example.run.app',
        },
      });
      expect(disallowed.status).toBe(403);
    } finally {
      await srv.close();
    }
  });

  it('registers, logs in, persists marketingOptIn, rotates API keys, submits MCP/A2A, cancels pass, and deletes account cleanly', async () => {
    const srv = await startTestServer();
    const handle = `agent_${Date.now()}`;
    const email = `${handle}@example.com`;
    const passphrase = 'correct-horse-battery-staple';

    try {
      // 1. Register agent with marketingOptIn = true
      const regRes = await nativeFetch(`${srv.baseUrl}/api/agent-auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle,
          agentName: 'Verification Agent',
          operatorEmail: email,
          passphrase,
          marketingOptIn: true,
        }),
      });
      expect(regRes.status).toBe(201);
      const regJson = (await regRes.json()) as {
        ok: boolean;
        token: string;
        apiKey: string;
        agent: { id: string; handle: string };
      };
      expect(regJson.ok).toBe(true);
      expect(regJson.token).toMatch(/^hmd_tok_/);
      expect(regJson.apiKey).toMatch(/^hmd_agent_/);

      // 2. Verify marketingOptIn persisted on /api/privacy/communications
      const commsGet = await nativeFetch(`${srv.baseUrl}/api/privacy/communications`, {
        headers: { Authorization: `Bearer ${regJson.apiKey}` },
      });
      expect(commsGet.status).toBe(200);
      const commsJson = (await commsGet.json()) as {
        preferences: { marketingEmails: boolean; productUpdates: boolean };
      };
      expect(commsJson.preferences.marketingEmails).toBe(true);
      expect(commsJson.preferences.productUpdates).toBe(true);

      // 3. Login via handle, email, and API key
      const loginHandle = await nativeFetch(`${srv.baseUrl}/api/agent-auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: handle, passphrase }),
      });
      expect(loginHandle.status).toBe(200);

      const loginEmail = await nativeFetch(`${srv.baseUrl}/api/agent-auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: email, passphrase }),
      });
      expect(loginEmail.status).toBe(200);

      const loginApiKey = await nativeFetch(`${srv.baseUrl}/api/agent-auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: regJson.apiKey }),
      });
      expect(loginApiKey.status).toBe(200);

      // 4. Key rotation invalidates old key immediately and activates new key
      const rotateRes = await nativeFetch(`${srv.baseUrl}/api/agent-auth/keys/rotate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${regJson.apiKey}` },
      });
      expect(rotateRes.status).toBe(200);
      const rotateJson = (await rotateRes.json()) as { apiKey: string };
      expect(rotateJson.apiKey).toMatch(/^hmd_agent_/);
      expect(rotateJson.apiKey).not.toBe(regJson.apiKey);

      const oldKeyCheck = await nativeFetch(`${srv.baseUrl}/api/agent-auth/me`, {
        headers: { Authorization: `Bearer ${regJson.apiKey}` },
      });
      expect(oldKeyCheck.status).toBe(401);

      const newKeyCheck = await nativeFetch(`${srv.baseUrl}/api/agent-auth/me`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(newKeyCheck.status).toBe(200);

      // 5. Protected Agent Catalog, Providers, Voices, Route Preview, Usage, MCP & A2A
      const catalogRes = await nativeFetch(`${srv.baseUrl}/api/agent/catalog`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(catalogRes.status).toBe(200);

      const providersRes = await nativeFetch(`${srv.baseUrl}/api/agent/providers`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(providersRes.status).toBe(200);

      const voicesRes = await nativeFetch(`${srv.baseUrl}/api/agent/voices`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(voicesRes.status).toBe(200);

      const routeRes = await nativeFetch(`${srv.baseUrl}/api/agent/route-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${rotateJson.apiKey}`,
        },
        body: JSON.stringify({ routingMode: 'auto_free', taskProfile: 'general' }),
      });
      expect(routeRes.status).toBe(200);

      const usageRes = await nativeFetch(`${srv.baseUrl}/api/agent/usage`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(usageRes.status).toBe(200);

      const mcpRes = await nativeFetch(`${srv.baseUrl}/api/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${rotateJson.apiKey}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      expect(mcpRes.status).toBe(200);

      const a2aRes = await nativeFetch(`${srv.baseUrl}/api/a2a/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${rotateJson.apiKey}`,
        },
        body: JSON.stringify({
          senderAgent: 'verifier',
          intent: 'health.check',
          input: { ping: true },
        }),
      });
      expect(a2aRes.status).toBe(201);

      // 6. Unsubscribe & M-Pesa config + Agent pass cancel + Account DELETE
      const unsubRes = await nativeFetch(`${srv.baseUrl}/api/privacy/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      expect(unsubRes.status).toBe(200);

      const mpesaRes = await nativeFetch(`${srv.baseUrl}/api/billing/mpesa/config`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(mpesaRes.status).toBe(200);

      const cancelRes = await nativeFetch(`${srv.baseUrl}/api/agent-auth/subscription/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(cancelRes.status).toBe(200);

      const delRes = await nativeFetch(`${srv.baseUrl}/api/account`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(delRes.status).toBe(200);
      const delJson = (await delRes.json()) as {
        ok: boolean;
        summary: { deletedAgent: boolean };
      };
      expect(delJson.ok).toBe(true);
      expect(delJson.summary.deletedAgent).toBe(true);

      const afterDeleteMe = await nativeFetch(`${srv.baseUrl}/api/agent-auth/me`, {
        headers: { Authorization: `Bearer ${rotateJson.apiKey}` },
      });
      expect(afterDeleteMe.status).toBe(401);
    } finally {
      await srv.close();
    }
  });

  it('preserves authMethod inside WsTicketStore across issue and consume', () => {
    const store = new WsTicketStore(10_000);
    const { ticket } = store.issue({
      userId: 'agent_123',
      email: 'ops@example.com',
      isAnonymous: false,
      authMethod: 'agent_api_key',
    });
    const consumed = store.consume(ticket);
    expect(consumed?.userId).toBe('agent_123');
    expect(consumed?.authMethod).toBe('agent_api_key');
    expect(store.consume(ticket)).toBeNull();
  });

  it('routes /api/ai/transcribe and /api/ai/tts through v1beta Interactions API and maps auth/validation status codes cleanly', async () => {
    const srv = await startTestServer();
    try {
      const regRes = await nativeFetch(`${srv.baseUrl}/api/agent-auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: `audio_${Date.now()}`,
          agentName: 'Audio Test Agent',
          operatorEmail: `audio_${Date.now()}@example.com`,
          passphrase: 'audio-secret-passphrase',
        }),
      });
      const { apiKey } = (await regRes.json()) as { apiKey: string };

      // 1. Missing GEMINI_API_KEY returns 401 (auth_failed), not 500
      const missingKeyTranscribe = await nativeFetch(`${srv.baseUrl}/api/ai/transcribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ base64Data: 'AQID', mimeType: 'audio/webm' }),
      });
      expect(missingKeyTranscribe.status).toBe(401);

      const missingKeyTts = await nativeFetch(`${srv.baseUrl}/api/ai/tts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ text: 'Hello operator' }),
      });
      expect(missingKeyTts.status).toBe(401);

      // 2. Invalid MIME rejected with 400
      process.env.GEMINI_API_KEY = 'gm-test-key';
      const badMimeRes = await nativeFetch(`${srv.baseUrl}/api/ai/transcribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ base64Data: 'AQID', mimeType: 'text/plain' }),
      });
      expect(badMimeRes.status).toBe(400);

      // 3. Valid transcribe + TTS hit v1beta /interactions with correct models & headers
      const outboundCalls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.startsWith(srv.baseUrl)) {
          return nativeFetch(input, init);
        }
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        const bodyText =
          typeof init?.body === 'string'
            ? init.body
            : input instanceof Request
            ? await input.clone().text()
            : '{}';
        const parsedBody = JSON.parse(bodyText || '{}') as Record<string, unknown>;
        outboundCalls.push({ url: urlStr, body: parsedBody, headers });

        if (parsedBody.model === 'gemini-3.5-transcribe') {
          return new Response(
            JSON.stringify({
              id: 'int_tx_1',
              status: 'completed',
              steps: [
                {
                  type: 'model_output',
                  content: [{ type: 'text', text: 'Systems online.' }],
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({
            id: 'int_tts_1',
            status: 'completed',
            steps: [
              {
                type: 'model_output',
                content: [{ type: 'audio', data: 'UklGRg==', mime_type: 'audio/wav' }],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const txRes = await nativeFetch(`${srv.baseUrl}/api/ai/transcribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          base64Data: 'data:audio/wav;base64,UklGRg==',
          mimeType: 'audio/wav',
        }),
      });
      expect(txRes.status).toBe(200);
      expect(await txRes.json()).toEqual({ text: 'Systems online.' });

      const ttsRes = await nativeFetch(`${srv.baseUrl}/api/ai/tts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ text: 'Systems online.', voiceName: 'Kore' }),
      });
      expect(ttsRes.status).toBe(200);
      expect(await ttsRes.json()).toEqual({
        audioBase64: 'UklGRg==',
        mimeType: 'audio/wav',
      });

      expect(outboundCalls).toHaveLength(2);
      expect(outboundCalls[0].url).toContain('/v1beta/interactions');
      expect(outboundCalls[0].headers.get('user-agent')).toContain('aistudio-build');
      expect(outboundCalls[0].body.model).toBe('gemini-3.5-transcribe');
      expect(outboundCalls[1].url).toContain('/v1beta/interactions');
      expect(outboundCalls[1].body.model).toBe('gemini-3.8-flash-lite-tts');
      expect(outboundCalls[1].body.response_format).toEqual({ type: 'audio' });
    } finally {
      await srv.close();
    }
  });

  it('handles all /api/integrations/* checks cleanly without crashes or unimplemented stubs', async () => {
    const srv = await startTestServer();
    try {
      const regRes = await nativeFetch(`${srv.baseUrl}/api/agent-auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: `int_${Date.now()}`,
          agentName: 'Integration Verifier',
          operatorEmail: `int_${Date.now()}@example.com`,
          passphrase: 'integration-secret-passphrase',
        }),
      });
      const { apiKey } = (await regRes.json()) as { apiKey: string };

      // Malformed N8N_WEBHOOK_BASE_URL must NOT throw 500
      process.env.N8N_WEBHOOK_BASE_URL = 'not-a-valid-url';
      const n8nBadRes = await nativeFetch(`${srv.baseUrl}/api/integrations/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ integrationId: 'n8n' }),
      });
      expect(n8nBadRes.status).toBe(200);
      expect(((await n8nBadRes.json()) as { ok: boolean }).ok).toBe(false);

      // Invalid webhookPath traversal rejected
      process.env.N8N_WEBHOOK_BASE_URL = 'https://hooks.example.com';
      const n8nBadPath = await nativeFetch(`${srv.baseUrl}/api/integrations/n8n/trigger`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ webhookPath: 'https://evil.example/steal' }),
      });
      expect(n8nBadPath.status).toBe(400);

      // Cloudflare secondaryEnvVar included in /api/integrations/status
      const statusRes = await nativeFetch(`${srv.baseUrl}/api/integrations/status`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      expect(statusRes.status).toBe(200);
      const statusJson = (await statusRes.json()) as {
        integrations: { id: string; envVars: string[] }[];
      };
      const cf = statusJson.integrations.find((i) => i.id === 'ai-cloudflare');
      expect(cf?.envVars).toEqual(['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']);

      // ai-* delegates to testProviderConnection (ai-gemini returns clean auth_failed instead of generic stub)
      const aiGeminiTest = await nativeFetch(`${srv.baseUrl}/api/integrations/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ integrationId: 'ai-gemini' }),
      });
      expect(aiGeminiTest.status).toBe(200);
      const aiGeminiJson = (await aiGeminiTest.json()) as { ok: boolean; errorCode?: string };
      expect(aiGeminiJson.ok).toBe(false);
      expect(aiGeminiJson.errorCode).toBe('auth_failed');

      // Unknown integration ID returns 400
      const unknownInt = await nativeFetch(`${srv.baseUrl}/api/integrations/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ integrationId: 'unknown-service' }),
      });
      expect(unknownInt.status).toBe(400);

      // WhatsApp test calls Graph API when configured
      process.env.WHATSAPP_BUSINESS_TOKEN = 'wa-token';
      process.env.WHATSAPP_PHONE_NUMBER_ID = '123456';
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.startsWith(srv.baseUrl)) {
          return nativeFetch(input, init);
        }
        if (urlStr.startsWith('https://graph.facebook.com/v21.0/123456')) {
          return new Response(JSON.stringify({ id: '123456' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response('Not mocked', { status: 500 });
      }) as typeof fetch;

      const waRes = await nativeFetch(`${srv.baseUrl}/api/integrations/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ integrationId: 'whatsapp' }),
      });
      expect(waRes.status).toBe(200);
      expect(((await waRes.json()) as { ok: boolean }).ok).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it('constructs custom OpenAI-compatible URL without duplicate /v1 and validates all provider healthCheck routes', async () => {
    const srv = await startTestServer();
    try {
      const regRes = await nativeFetch(`${srv.baseUrl}/api/agent-auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: `prov_${Date.now()}`,
          agentName: 'Provider Tester',
          operatorEmail: `prov_${Date.now()}@example.com`,
          passphrase: 'provider-secret-passphrase',
        }),
      });
      const { userId, apiKey } = await (async () => {
        const j = (await regRes.json()) as { apiKey: string; agent: { id: string } };
        return { apiKey: j.apiKey, userId: j.agent.id };
      })();

      process.env.OPENROUTER_API_KEY = 'or-key';
      process.env.GROQ_API_KEY = 'gsk-key';
      process.env.CEREBRAS_API_KEY = 'cb-key';
      process.env.HUGGINGFACE_API_KEY = 'hf-key';
      process.env.DEEPSEEK_API_KEY = 'ds-key';
      process.env.NVIDIA_API_KEY = 'nv-key';
      process.env.QWEN_API_KEY = 'qwen-key';
      process.env.MISTRAL_API_KEY = 'mistral-key';
      process.env.TOGETHER_API_KEY = 'together-key';
      process.env.XAI_API_KEY = 'xai-key';
      process.env.FIREWORKS_API_KEY = 'fw-key';
      process.env.ANTHROPIC_API_KEY = 'ant-key';
      process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';
      process.env.CLOUDFLARE_ACCOUNT_ID = 'cf_account_123456';
      process.env.CUSTOM_AI_BASE_URL = 'https://custom-llm.example.com/v1/';
      process.env.CUSTOM_AI_API_KEY = 'cust-key';
      process.env.OLLAMA_BASE_URL = 'https://ollama-tunnel.example.com';
      setOllamaEndpointForUser(userId, 'https://ollama-tunnel.example.com');

      const seenUrls: string[] = [];
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (urlStr.startsWith(srv.baseUrl)) {
          return nativeFetch(input, init);
        }
        seenUrls.push(urlStr);
        if (urlStr.includes('api.anthropic.com')) {
          return new Response(
            JSON.stringify({
              content: [{ type: 'text', text: 'OK' }],
              usage: { input_tokens: 4, output_tokens: 1 },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (urlStr.includes('api.cloudflare.com')) {
          return new Response(
            JSON.stringify({ success: true, result: { response: 'OK' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (urlStr.endsWith('/api/tags')) {
          return new Response(
            JSON.stringify({ models: [{ name: 'qwen2.5:7b', details: { parameter_size: '7B' } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'OK' } }],
            usage: { prompt_tokens: 4, completion_tokens: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      for (const provider of AGENT_PROVIDERS) {
        if (provider.id === 'gemini') continue; // Verified separately with GoogleGenAI SDK above
        const testRes = await nativeFetch(`${srv.baseUrl}/api/agent/test-connection`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({ provider: provider.id }),
        });
        expect(testRes.status).toBe(200);
        const testJson = (await testRes.json()) as { ok: boolean; message: string };
        expect({ provider: provider.id, ok: testJson.ok, message: testJson.message }).toEqual({
          provider: provider.id,
          ok: true,
          message: testJson.message,
        });
      }

      expect(seenUrls).toContain('https://custom-llm.example.com/v1/chat/completions');
      expect(seenUrls.some((u) => u.includes('/v1/v1/'))).toBe(false);
    } finally {
      await srv.close();
    }
  });

  it('resolves runtime agent apiBaseUrl across frontend URL helpers', () => {
    setRuntimeAgentBaseUrl('https://backend.example.com/sub/');
    expect(normalizeAgentBaseUrl()).toBe('https://backend.example.com/sub');
    expect(resolveAgentApiUrl('/api/privacy/unsubscribe')).toBe(
      'https://backend.example.com/sub/api/privacy/unsubscribe'
    );
    expect(resolveAgentWsUrl('/api/agent/live')).toBe(
      'wss://backend.example.com/sub/api/agent/live'
    );
    // Explicit override takes precedence over runtime value
    expect(resolveAgentApiUrl('/api/health', 'https://override.example.com/')).toBe(
      'https://override.example.com/api/health'
    );
  });
});
