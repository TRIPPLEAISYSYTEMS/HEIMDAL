import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  loginAgentAccount,
  registerAgentAccount,
  rotateAgentApiKey,
  verifyAgentCredential,
} from '../../server/agentIdentity';
import { evaluateToolPermission, validateToolArgs } from '../../server/orchestrator';
import { buildHeimdalApp } from '../../server';

describe('AI Agent Identity, $29 Pass & SSRF Protections', () => {
  it('registers an AI agent with $29/mo Autonomous Agent Pass and verifies both token & API key', async () => {
    const suffix = Date.now().toString(36);
    const res = registerAgentAccount({
      handle: `unit-agent-${suffix}`,
      agentName: 'Unit Test Autonomous Agent',
      operatorEmail: `unit-${suffix}@example.com`,
      passphrase: 'strong-passphrase-123',
      modelFamily: 'gemini-4-hydrogen',
      contextWindow: 1000000,
      autonomyLevel: 4,
      protocols: ['mcp', 'a2a', 'json-rpc'],
      scopes: ['workspace:read', 'workspace:write', 'system:design_build', 'modules:publish'],
      deterministicJson: true,
      idempotencyRequired: true,
      memoryNamespace: `ns-${suffix}`,
      webhookCallbackUrl: 'https://hooks.example.com/heimdal-callback',
      plan: 'agent_pro_29',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.token.startsWith('hmd_tok_')).toBe(true);
    expect(res.apiKey.startsWith('hmd_agent_')).toBe(true);
    expect(res.agent.subscription.planId).toBe('agent_pro_29');
    expect(res.agent.subscription.priceUsd).toBe(29);
    expect(res.agent.subscription.billingCycle).toBe('monthly');
    expect(res.agent.subscription.status).toBe('active');
    expect(res.agent.scopes).toContain('system:design_build');

    const verifiedByToken = verifyAgentCredential(res.token);
    expect(verifiedByToken?.userId).toBe(res.agent.id);
    expect(verifiedByToken?.isAnonymous).toBe(false);
    expect(verifiedByToken?.authMethod).toBe('agent_token');

    const verifiedByKey = verifyAgentCredential(res.apiKey);
    expect(verifiedByKey?.userId).toBe(res.agent.id);
    expect(verifiedByKey?.authMethod).toBe('agent_api_key');

    const loginPass = loginAgentAccount({
      identifier: `unit-agent-${suffix}`,
      passphrase: 'strong-passphrase-123',
    });
    expect(loginPass.ok).toBe(true);

    const loginKey = loginAgentAccount({ apiKey: res.apiKey });
    expect(loginKey.ok).toBe(true);

    const duplicate = registerAgentAccount({
      handle: `unit-agent-${suffix}`,
      agentName: 'Duplicate Agent',
      operatorEmail: `dup-${suffix}@example.com`,
      passphrase: 'another-passphrase-123',
      plan: 'agent_pro_29',
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.status).toBe(409);
    }

    const rotated = rotateAgentApiKey(res.agent.id);
    expect(rotated.ok).toBe(true);
    if (rotated.ok) {
      expect(verifyAgentCredential(res.apiKey)).toBeNull();
      expect(verifyAgentCredential(rotated.apiKey)?.userId).toBe(res.agent.id);
    }
  });

  it('rejects private/loopback webhook callback URLs via SSRF validation', () => {
    const suffix = `${Date.now().toString(36)}ssrf`;
    const blocked = registerAgentAccount({
      handle: `ssrf-agent-${suffix}`,
      agentName: 'SSRF Probe Agent',
      operatorEmail: `ssrf-${suffix}@example.com`,
      passphrase: 'strong-passphrase-123',
      webhookCallbackUrl: 'http://127.0.0.1:8080/steal-metadata',
      plan: 'agent_pro_29',
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(400);
    }
  });

  it('validates & authorizes unlimited builder tools in orchestrator', () => {
    expect(evaluateToolPermission('design_custom_module', 4).allowed).toBe(true);
    expect(evaluateToolPermission('add_custom_module_record', 4).allowed).toBe(true);
    expect(evaluateToolPermission('register_custom_tool', 4).allowed).toBe(true);
    expect(evaluateToolPermission('design_custom_module', 2).allowed).toBe(false);

    expect(
      validateToolArgs('design_custom_module', {
        name: 'Autonomous Deals',
        layout: 'kanban',
        fields: [{ key: 'title', label: 'Deal', type: 'text', required: true }],
      }).ok
    ).toBe(true);
    expect(
      validateToolArgs('design_custom_module', {
        name: 'Empty',
        fields: [],
      }).ok
    ).toBe(false);
  });
});

describe('Heimdal Agent Protocol & HTTP Integration', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const { app } = buildHeimdalApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves /llms.txt, /.well-known/agent.json, and /agents.json publicly with $29 subscription details', async () => {
    const llmsRes = await fetch(`${baseUrl}/llms.txt`);
    expect(llmsRes.status).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain('/api/agent-auth/register');
    expect(llmsText).toContain('$29');

    const cardRes = await fetch(`${baseUrl}/.well-known/agent.json`);
    expect(cardRes.status).toBe(200);
    const cardJson = (await cardRes.json()) as {
      pricing?: { amount?: number; planId?: string };
      endpoints?: { mcp?: string };
    };
    expect(cardJson.pricing?.amount).toBe(29);
    expect(cardJson.pricing?.planId).toBe('agent_pro_29');
    expect(cardJson.endpoints?.mcp).toBe('/api/mcp');

    const agentsRes = await fetch(`${baseUrl}/agents.json`);
    expect(agentsRes.status).toBe(200);
    const agentsJson = (await agentsRes.json()) as {
      subscription?: { price_usd?: number; signup_endpoint?: string };
    };
    expect(agentsJson.subscription?.price_usd).toBe(29);
    expect(agentsJson.subscription?.signup_endpoint).toBe('/api/agent-auth/register');
  });

  it('supports end-to-end AI signup, custom module & tool authoring, MCP JSON-RPC, and A2A tasks', async () => {
    const suffix = Date.now().toString(36);

    // Unauthenticated access to protected Agent OS must fail cleanly
    const unauth = await fetch(`${baseUrl}/api/agent-os/modules`);
    expect(unauth.status).toBe(401);

    // 1. Register agent via HTTP JSON
    const regRes = await fetch(`${baseUrl}/api/agent-auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle: `http-agent-${suffix}`,
        agentName: 'HTTP Integration Agent',
        operatorEmail: `http-${suffix}@example.com`,
        passphrase: 'integration-secret-pass',
        plan: 'agent_pro_29',
      }),
    });
    expect(regRes.status).toBe(201);
    const regData = (await regRes.json()) as {
      ok: boolean;
      token: string;
      apiKey: string;
      agent: { id: string; subscription: { priceUsd: number } };
    };
    expect(regData.ok).toBe(true);
    expect(regData.agent.subscription.priceUsd).toBe(29);

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regData.token}`,
    };

    // 2. Verify /api/agent-auth/me
    const meRes = await fetch(`${baseUrl}/api/agent-auth/me`, { headers: authHeaders });
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as { principalType: string; agent: { id: string } };
    expect(meData.principalType).toBe('ai_agent');
    expect(meData.agent.id).toBe(regData.agent.id);

    // 3. Create unlimited custom module
    const modRes = await fetch(`${baseUrl}/api/agent-os/modules`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Autonomous Bounty Queue',
        slug: `bounty-queue-${suffix}`,
        description: 'Tracks incoming engineering bounties',
        layout: 'table',
        fields: [
          { id: 'f1', key: 'title', label: 'Title', type: 'text', required: true },
          { id: 'f2', key: 'reward_usd', label: 'Reward', type: 'currency', required: false },
        ],
        records: [],
      }),
    });
    expect(modRes.status).toBe(201);

    // 4. Publish custom MCP tool bound to that custom module
    const toolRes = await fetch(`${baseUrl}/api/agent-os/tools`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'log_bounty_item',
        description: 'Appends a bounty record into Autonomous Bounty Queue',
        actionType: 'custom_record',
        targetModuleSlug: `bounty-queue-${suffix}`,
        parametersSchema: {
          type: 'object',
          properties: { title: { type: 'string' }, reward_usd: { type: 'number' } },
          required: ['title'],
        },
      }),
    });
    expect(toolRes.status).toBe(201);

    // 5. Exercise MCP JSON-RPC initialize, tools/list, resources/list, tools/call
    const mcpInit = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    });
    expect(mcpInit.status).toBe(200);
    const mcpInitJson = (await mcpInit.json()) as { result: { protocolVersion: string } };
    expect(mcpInitJson.result.protocolVersion).toBe('2025-03-26');

    const mcpTools = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    });
    const mcpToolsJson = (await mcpTools.json()) as { result: { tools: { name: string }[] } };
    expect(mcpToolsJson.result.tools.some((t) => t.name === 'log_bounty_item')).toBe(true);
    expect(mcpToolsJson.result.tools.some((t) => t.name === 'design_custom_module')).toBe(true);

    const mcpCall = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'log_bounty_item',
          arguments: { title: 'Ship MCP Federation', reward_usd: 500 },
        },
      }),
    });
    expect(mcpCall.status).toBe(200);

    // Confirm MCP custom tool call persisted record into custom module
    const listModsRes = await fetch(`${baseUrl}/api/agent-os/modules`, { headers: authHeaders });
    const listModsJson = (await listModsRes.json()) as {
      modules: { slug: string; records: { title?: string }[] }[];
    };
    const createdMod = listModsJson.modules.find((m) => m.slug === `bounty-queue-${suffix}`);
    expect(createdMod?.records.some((r) => r.title === 'Ship MCP Federation')).toBe(true);

    // 6. Exercise A2A Task Exchange
    const a2aRes = await fetch(`${baseUrl}/api/a2a/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.apiKey}`,
      },
      body: JSON.stringify({
        senderAgent: 'peer-planner-agent',
        intent: 'sync_workspace_schema',
        input: { target: `bounty-queue-${suffix}` },
      }),
    });
    expect(a2aRes.status).toBe(201);
    const a2aJson = (await a2aRes.json()) as {
      ok: boolean;
      task: { status: string; artifacts: { name: string }[] };
    };
    expect(a2aJson.ok).toBe(true);
    expect(a2aJson.task.status).toBe('completed');
    expect(a2aJson.task.artifacts.length).toBeGreaterThan(0);
  });
});
