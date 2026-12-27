import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getNvidiaApiKeyPool,
  getNvidiaPoolStatus,
  getOrderedNvidiaKeys,
  hasAnyNvidiaApiKey,
  markNvidiaKeyCooldown,
  resetNvidiaKeyPoolForTests,
} from '../../server/ai/nvidiaKeyPool.ts';
import { openAiCompatibleProviderAdapter } from '../../server/ai/providers/openAiCompatibleProvider.ts';
import { sharedQuotaManager } from '../../server/ai/quotaManager.ts';

const ORIGINAL_ENV = { ...process.env };

function resetNvidiaEnv() {
  delete process.env.NVIDIA_API_KEY;
  delete process.env.NVIDIA_API_KEY_2;
  delete process.env.NVIDIA_API_KEY_3;
  delete process.env.NVIDIA_API_KEYS;
}

describe('NVIDIA multi-key backup pool', () => {
  beforeEach(() => {
    resetNvidiaEnv();
    resetNvidiaKeyPoolForTests();
    sharedQuotaManager.resetForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
    resetNvidiaKeyPoolForTests();
  });

  it('collects deduplicated keys from NVIDIA_API_KEY, _2, _3 and comma-separated lists', () => {
    process.env.NVIDIA_API_KEY = 'nvapi-key-one, nvapi-key-two';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-key-two';
    process.env.NVIDIA_API_KEY_3 = 'nvapi-key-three';

    expect(hasAnyNvidiaApiKey()).toBe(true);
    expect(getNvidiaApiKeyPool()).toEqual([
      'nvapi-key-one',
      'nvapi-key-two',
      'nvapi-key-three',
    ]);
  });

  it('skips cooling-down keys and round-robins across healthy keys', () => {
    process.env.NVIDIA_API_KEY = 'nvapi-one';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-two';
    process.env.NVIDIA_API_KEY_3 = 'nvapi-three';

    const first = getOrderedNvidiaKeys(undefined, undefined, 1000);
    const second = getOrderedNvidiaKeys(undefined, undefined, 1000);
    expect(first.keys[0]).toBe('nvapi-one');
    expect(second.keys[0]).toBe('nvapi-two');

    markNvidiaKeyCooldown('nvapi-one', 'rate_limited', 60_000, 1000);
    const afterCooldown = getOrderedNvidiaKeys(undefined, undefined, 2000);
    expect(afterCooldown.allCoolingDown).toBe(false);
    expect(afterCooldown.keys).not.toContain('nvapi-one');
    expect(getNvidiaPoolStatus(undefined, 2000)).toEqual({
      totalKeys: 3,
      healthyKeys: 2,
      coolingKeys: 1,
    });
  });

  it('automatically fails over to backup key #2 when key #1 hits HTTP 429', async () => {
    process.env.NVIDIA_API_KEY = 'nvapi-primary';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-backup-2';
    process.env.NVIDIA_API_KEY_3 = 'nvapi-backup-3';

    const seenAuth: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      seenAuth.push(headers.Authorization || '');
      if (headers.Authorization === 'Bearer nvapi-primary') {
        return new Response('Rate limit exceeded', {
          status: 429,
          headers: { 'retry-after': '60' },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Backup reply OK' } }],
          usage: { prompt_tokens: 10, completion_tokens: 4 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const result = await openAiCompatibleProviderAdapter.generate({
      providerId: 'nvidia',
      modelId: 'meta/llama-3.3-70b-instruct',
      systemInstruction: 'You are Heimdal.',
      messages: [{ id: 'msg-1', role: 'user', text: 'Ping' }],
      agentConfig: {
        provider: 'nvidia',
        model: 'meta/llama-3.3-70b-instruct',
        routingMode: 'manual',
        reasoningDepth: 'balanced',
        autonomyMode: 'ask',
        persona: 'executive',
      } as never,
      supportsTools: false,
      supportsVision: false,
    });

    expect(seenAuth).toEqual(['Bearer nvapi-primary', 'Bearer nvapi-backup-2']);
    expect(result.replyText).toBe('Backup reply OK');
    expect(getNvidiaPoolStatus()).toEqual({
      totalKeys: 3,
      healthyKeys: 2,
      coolingKeys: 1,
    });
  });

  it('healthCheck reports how many backup keys are healthy', async () => {
    process.env.NVIDIA_API_KEY = 'nvapi-a';
    process.env.NVIDIA_API_KEY_2 = 'nvapi-b';
    process.env.NVIDIA_API_KEY_3 = 'nvapi-c';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer nvapi-b') {
        return new Response('Too many requests', { status: 429 });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const check = await openAiCompatibleProviderAdapter.healthCheck({
      providerId: 'nvidia',
      modelId: 'meta/llama-3.3-70b-instruct',
    });

    expect(check.ok).toBe(true);
    expect(check.message).toContain('2/3 backup keys healthy');
  });
});
