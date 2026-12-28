import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildMemorySystemContext,
  buildModelLibraryCatalog,
  computeCreditsUsageMetrics,
  filterAgentMemories,
  filterCatalogModels,
  maskApiKey,
  validateProviderKeyInput,
} from './intelligenceHubLogic.ts';
import type { AIMemoryItem, AIUsageRecord } from '../../types/neuralTrack.ts';

describe('intelligenceHubLogic', () => {
  it('masks API keys safely without exposing full secrets', () => {
    assert.equal(maskApiKey(''), '');
    assert.equal(maskApiKey('abcd'), '••••');
    assert.equal(maskApiKey('12345678'), '••••5678');
    assert.equal(maskApiKey('gsk_secret_token_9876'), 'gsk_••••9876');
  });

  it('validates provider API keys and special endpoints', () => {
    assert.equal(validateProviderKeyInput('groq', { apiKey: 'gsk_12345678' }).ok, true);
    assert.equal(validateProviderKeyInput('groq', { apiKey: 'short' }).ok, false);
    assert.equal(
      validateProviderKeyInput('cloudflare', { apiKey: 'cf_token_12345', secondaryKey: 'bad' }).ok,
      false
    );
    assert.equal(
      validateProviderKeyInput('cloudflare', {
        apiKey: 'cf_token_12345',
        secondaryKey: 'account_12345678',
      }).ok,
      true
    );
    assert.equal(
      validateProviderKeyInput('ollama', { baseUrl: 'http://127.0.0.1:11434' }).ok,
      true
    );
    assert.equal(validateProviderKeyInput('ollama', { baseUrl: 'not-a-url' }).ok, false);
  });

  it('hydrates static catalog immediately and marks plugged-in client keys as ready', () => {
    const catalog = buildModelLibraryCatalog({
      pluggedKeys: {
        groq: { apiKey: 'gsk_client_123456', lastTestOk: true, lastLatencyMs: 145 },
      },
    });

    assert.ok(catalog.length >= 10);
    const groq = catalog.find((p) => p.id === 'groq');
    assert.ok(groq);
    assert.equal(groq.configured, true);
    assert.equal(groq.hasClientKey, true);
    assert.equal(groq.credentialStatus, 'test_passed');
    assert.equal(groq.keyPreview, 'gsk_••••3456');

    const readyRows = filterCatalogModels(catalog, {
      query: '',
      providerId: 'all',
      tier: 'all',
      readyOnly: true,
    });
    assert.ok(readyRows.length > 0);
    assert.ok(readyRows.every((row) => row.provider.id === 'groq'));

    const withDiscovered = buildModelLibraryCatalog({
      pluggedKeys: {
        nvidia: { apiKey: 'nvapi-live-test-1234' },
      },
      discoveredModelsByProvider: {
        nvidia: [
          {
            providerId: 'nvidia',
            modelId: 'nvidia/nemotron-3-ultra-550b-a55b',
            displayName: 'nvidia/nemotron-3-ultra-550b-a55b (NIM)',
            freeTierStatus: 'free_limited',
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: false,
            discoverySource: 'live_api',
            isAvailable: true,
          },
        ],
      },
    });
    const nvidia = withDiscovered.find((p) => p.id === 'nvidia');
    assert.ok(nvidia);
    assert.equal(nvidia.modelsSource, 'live_key');
    assert.equal(nvidia.models.length, 1);
    assert.equal(nvidia.models[0].modelId, 'nvidia/nemotron-3-ultra-550b-a55b');
  });

  it('filters and sorts AI agent memories and omits expired entries from system context', () => {
    const memories: AIMemoryItem[] = [
      {
        id: 'm1',
        category: 'user_preferences',
        title: 'Concise Responses',
        content: 'Prefer bulleted action items with deadlines.',
        sourceRef: 'manual',
        confidence: 1,
        relevance: 1,
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-02T08:00:00.000Z',
      },
      {
        id: 'm2',
        category: 'active_projects',
        title: 'Q1 Launch',
        content: 'Ship analytics API before Friday.',
        sourceRef: 'manual',
        confidence: 1,
        relevance: 1,
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-05T08:00:00.000Z',
      },
      {
        id: 'm3',
        category: 'decisions',
        title: 'Old Note',
        content: 'Expired test note.',
        sourceRef: 'manual',
        confidence: 1,
        relevance: 0.5,
        expiresAt: '2020-01-01T00:00:00.000Z',
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-01T08:00:00.000Z',
      },
    ];

    const filtered = filterAgentMemories(memories, 'launch', 'active_projects');
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'm2');

    const sortedAll = filterAgentMemories(memories, '', 'all');
    assert.equal(sortedAll[0].id, 'm2');

    const promptBlock = buildMemorySystemContext(memories);
    assert.match(promptBlock, /Concise Responses/);
    assert.match(promptBlock, /Q1 Launch/);
    assert.doesNotMatch(promptBlock, /Expired test note/);
  });

  it('computes AI credits and usage metrics accurately across providers', () => {
    const now = new Date('2026-12-17T12:00:00.000Z');
    const records: AIUsageRecord[] = [
      {
        id: 'u1',
        providerId: 'anthropic',
        modelId: 'claude-sonnet-4-20250514',
        agentId: 'executive',
        inputTokens: 1000,
        outputTokens: 500,
        estimatedCostUsd: 0.0105,
        latencyMs: 800,
        status: 'ok',
        createdAt: '2026-12-17T09:00:00.000Z',
      },
      {
        id: 'u2',
        providerId: 'groq',
        modelId: 'llama-3.3-70b-versatile',
        agentId: 'executive',
        inputTokens: 400,
        outputTokens: 200,
        estimatedCostUsd: 0,
        latencyMs: 200,
        status: 'error',
        createdAt: '2026-12-10T09:00:00.000Z',
      },
    ];

    const summary = computeCreditsUsageMetrics(records, 5, now);
    assert.equal(summary.totalRequests, 2);
    assert.equal(summary.todayRequests, 1);
    assert.equal(summary.monthRequests, 2);
    assert.equal(summary.successfulRequests, 1);
    assert.equal(summary.failedRequests, 1);
    assert.equal(summary.totalInputTokens, 1400);
    assert.equal(summary.totalOutputTokens, 700);
    assert.equal(summary.totalTokens, 2100);
    assert.equal(summary.estimatedCostUsd, 0.0105);
    assert.equal(summary.creditsUsed, 10.5);
    assert.equal(summary.monthlyBudgetCredits, 5000);
    assert.equal(summary.avgLatencyMs, 500);
    assert.equal(summary.byProvider.length, 2);
    assert.equal(summary.byProvider[0].providerId, 'anthropic');
    assert.equal(summary.byProvider[1].errorCount, 1);
  });
});
