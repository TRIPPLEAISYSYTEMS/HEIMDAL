import http from 'http';
import type { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHeimdalApp } from '../../server';
import { sharedProviderRegistry } from '../../server/ai/providerRegistry';
import { sharedQuotaManager } from '../../server/ai/quotaManager';

describe('AI Intelligence Hub Provider Key & BYOK Endpoints', () => {
  beforeEach(() => {
    delete process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;
    sharedProviderRegistry.resetForTests();
    sharedQuotaManager.resetForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores, masks, and deletes per-user API keys and isolates BYOK endpoints', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_do_not_leak';

    const { app } = buildHeimdalApp({
      verifyToken: async (token) => {
        if (token === 'alice-token') {
          return {
            userId: 'alice-hub',
            email: 'alice@example.com',
            isAnonymous: false,
            authMethod: 'supabase_jwt',
          };
        }
        if (token === 'bob-token') {
          return {
            userId: 'bob-hub',
            email: 'bob@example.com',
            isAnonymous: false,
            authMethod: 'supabase_jwt',
          };
        }
        return null;
      },
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Unauthenticated cannot access server-stored keys
      const unauthSave = await fetch(`${baseUrl}/api/agent/providers/key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'groq', apiKey: 'gsk_user_key_123456' }),
      });
      expect(unauthSave.status).toBe(401);

      // Authenticated Alice saves a custom key for Anthropic (no env var on server)
      const aliceSave = await fetch(`${baseUrl}/api/agent/providers/key`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer alice-token',
        },
        body: JSON.stringify({ provider: 'anthropic', apiKey: 'sk-ant-alice-998877' }),
      });
      expect(aliceSave.status).toBe(200);
      const saveJson = (await aliceSave.json()) as {
        ok: boolean;
        keyPreview: string;
        catalog: { providers: { id: string; configured: boolean; hasUserKey?: boolean; keyPreview?: string }[] };
      };
      expect(saveJson.ok).toBe(true);
      expect(saveJson.keyPreview).toBe('sk-a••••8877');
      const aliceAnthropic = saveJson.catalog.providers.find((p) => p.id === 'anthropic');
      expect(aliceAnthropic?.configured).toBe(true);
      expect(aliceAnthropic?.hasUserKey).toBe(true);
      expect(aliceAnthropic?.keyPreview).toBe('sk-a••••8877');

      // Bob must NOT see Alice's plugged-in key
      const bobCatalog = await fetch(`${baseUrl}/api/agent/catalog`, {
        headers: { Authorization: 'Bearer bob-token' },
      });
      expect(bobCatalog.status).toBe(200);
      const bobJson = (await bobCatalog.json()) as {
        providers: { id: string; configured: boolean; hasUserKey?: boolean }[];
      };
      const bobAnthropic = bobJson.providers.find((p) => p.id === 'anthropic');
      expect(bobAnthropic?.configured).toBe(false);
      expect(bobAnthropic?.hasUserKey).toBe(false);

      // Alice deletes her plugged-in key
      const aliceDel = await fetch(`${baseUrl}/api/agent/providers/key/anthropic`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer alice-token' },
      });
      expect(aliceDel.status).toBe(200);
      const delJson = (await aliceDel.json()) as {
        catalog: { providers: { id: string; configured: boolean; hasUserKey?: boolean }[] };
      };
      expect(delJson.catalog.providers.find((p) => p.id === 'anthropic')?.configured).toBe(false);

      // Isolated BYOK test endpoint rejects empty caller key even though GROQ_API_KEY env is set
      const byokMissing = await fetch(`${baseUrl}/api/agent/byok/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'groq', apiKey: '' }),
      });
      expect(byokMissing.status).toBe(200);
      const byokMissingJson = (await byokMissing.json()) as { ok: boolean; errorCode?: string };
      expect(byokMissingJson.ok).toBe(false);
      expect(byokMissingJson.errorCode).toBe('auth_failed');

      // Isolated BYOK stream rejects empty caller key with 400
      const byokStreamMissing = await fetch(`${baseUrl}/api/agent/byok/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'groq',
          model: 'llama-3.3-70b-versatile',
          messages: [{ id: '1', role: 'user', text: 'hi' }],
        }),
      });
      expect(byokStreamMissing.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns CORS headers and JSON on /api parse errors and detects BYOK models in isolation', async () => {
    const prevAllowed = process.env.ALLOWED_ORIGIN;
    const prevNvidia = process.env.NVIDIA_API_KEY;
    process.env.ALLOWED_ORIGIN = 'https://trippleaisysytems.github.io/,https://localhost';
    process.env.NVIDIA_API_KEY = 'nvapi-server-secret-never-used';

    // Re-import dynamically isn't needed for localhost origin in non-prod; test both header presence & no-store
    const { app } = buildHeimdalApp({ verifyToken: async () => null });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Malformed JSON must return JSON 400 WITH Access-Control-Allow-Origin and Cache-Control: no-store
      const badJsonRes = await fetch(`${baseUrl}/api/agent/byok/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
        },
        body: '{invalid-json',
      });
      expect(badJsonRes.status).toBe(400);
      expect(badJsonRes.headers.get('content-type')).toContain('application/json');
      expect(badJsonRes.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
      expect(badJsonRes.headers.get('cache-control')).toBe('no-store');
      const badJsonBody = (await badJsonRes.json()) as { error?: string };
      expect(badJsonBody.error).toContain('Invalid JSON');

      // BYOK model discovery requires caller key (never uses server NVIDIA_API_KEY)
      const missingKeyRes = await fetch(`${baseUrl}/api/agent/byok/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'nvidia', apiKey: '' }),
      });
      expect(missingKeyRes.status).toBe(400);

      // BYOK model discovery blocks cloud metadata URLs on custom endpoints
      const ssrfRes = await fetch(`${baseUrl}/api/agent/byok/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'custom', baseUrl: 'http://169.254.169.254/v1' }),
      });
      expect(ssrfRes.status).toBe(400);

      // BYOK model discovery calls NVIDIA with caller key and filters non-chat utility models
      const originalFetch = globalThis.fetch;
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        if (url === 'https://integrate.api.nvidia.com/v1/models') {
          const headers = new Headers(init?.headers);
          expect(headers.get('authorization')).toBe('Bearer nvapi-caller-key-123456');
          return new Response(
            JSON.stringify({
              data: [
                { id: 'nvidia/nemotron-3-ultra-550b-a55b' },
                { id: 'nvidia/embed-qa-4' },
                { id: 'nvidia/nvclip' },
                { id: 'qwen/qwen4-35b-a3b' },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return originalFetch(input, init);
      });

      const discoverRes = await originalFetch(`${baseUrl}/api/agent/byok/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'nvidia', apiKey: 'nvapi-caller-key-123456' }),
      });
      // Restore spy before checking fetchSpy calls inside same test isn't needed
      expect(discoverRes.status).toBe(200);
      const discoverJson = (await discoverRes.json()) as {
        ok: boolean;
        models: { modelId: string }[];
      };
      expect(discoverJson.ok).toBe(true);
      expect(discoverJson.models.map((m) => m.modelId)).toEqual([
        'nvidia/nemotron-3-ultra-550b-a55b',
        'qwen/qwen4-35b-a3b',
      ]);
      expect(fetchSpy).toHaveBeenCalled();
    } finally {
      if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGIN;
      else process.env.ALLOWED_ORIGIN = prevAllowed;
      if (prevNvidia === undefined) delete process.env.NVIDIA_API_KEY;
      else process.env.NVIDIA_API_KEY = prevNvidia;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
