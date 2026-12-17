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
});
