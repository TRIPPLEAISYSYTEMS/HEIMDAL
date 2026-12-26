import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addOwnerTool,
  deleteOwnerCustomData,
  listA2ATasks,
  listOwnerModules,
  listOwnerTools,
  recordA2ATask,
  upsertOwnerModule,
} from '../../server/customModulesStore';
import { evaluateToolPermission, validateToolArgs } from '../../server/orchestrator';
import { buildHeimdalApp } from '../../server';

describe('Custom Modules Store & Orchestrator Validation', () => {
  it('stores and deletes owner-scoped modules, tools, and A2A tasks cleanly', () => {
    const ownerId = `user_${Date.now().toString(36)}`;
    const mod = upsertOwnerModule(ownerId, {
      name: 'Owner Test Module',
      slug: 'owner-test-module',
      description: 'Test module',
      layout: 'table',
      fields: [{ id: 'f1', key: 'title', label: 'Title', type: 'text', required: true }],
      records: [],
    });
    expect(listOwnerModules(ownerId)).toHaveLength(1);
    expect(listOwnerModules(ownerId)[0].id).toBe(mod.id);

    addOwnerTool(ownerId, {
      name: 'log_owner_item',
      description: 'Logs an item',
      parametersSchema: { type: 'object', properties: {} },
      actionType: 'custom_record',
      targetModuleSlug: mod.slug,
    });
    expect(listOwnerTools(ownerId)).toHaveLength(1);

    recordA2ATask(ownerId, {
      senderAgent: 'planner',
      intent: 'sync',
      input: {},
      status: 'completed',
      artifacts: [],
    });
    expect(listA2ATasks(ownerId)).toHaveLength(1);

    const summary = deleteOwnerCustomData(ownerId);
    expect(summary).toEqual({
      deletedModules: 1,
      deletedTools: 1,
      deletedA2ATasks: 1,
    });
    expect(listOwnerModules(ownerId)).toHaveLength(0);
    expect(listOwnerTools(ownerId)).toHaveLength(0);
    expect(listA2ATasks(ownerId)).toHaveLength(0);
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

describe('Heimdal Protocol & HTTP Integration (Human Auth Only)', () => {
  let server: http.Server;
  let baseUrl = '';
  const testUserToken = 'test-human-supabase-jwt';
  const testUserId = 'human-user-agentos-1';

  beforeAll(async () => {
    const { app } = buildHeimdalApp({
      verifyToken: async (token) => {
        if (token === testUserToken) {
          return {
            userId: testUserId,
            email: 'operator@example.com',
            isAnonymous: false,
            authMethod: 'test_token',
          };
        }
        return null;
      },
    });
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

  it('returns 404 for removed AI Agent Sign In / Register endpoints', async () => {
    const regRes = await fetch(`${baseUrl}/api/agent-auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle: 'removed-agent' }),
    });
    expect(regRes.status).toBe(404);

    const loginRes = await fetch(`${baseUrl}/api/agent-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'removed-agent', passphrase: 'secret' }),
    });
    expect(loginRes.status).toBe(404);

    const meRes = await fetch(`${baseUrl}/api/agent-auth/me`, {
      headers: { Authorization: `Bearer ${testUserToken}` },
    });
    expect(meRes.status).toBe(404);
  });

  it('serves /llms.txt, /.well-known/agent.json, and /agents.json without AI Agent auth endpoints', async () => {
    const llmsRes = await fetch(`${baseUrl}/llms.txt`);
    expect(llmsRes.status).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText).not.toContain('/api/agent-auth/');
    expect(llmsText).toContain('/api/mcp');

    const cardRes = await fetch(`${baseUrl}/.well-known/agent.json`);
    expect(cardRes.status).toBe(200);
    const cardJson = (await cardRes.json()) as {
      authentication?: { provider?: string; registrationEndpoint?: string };
      endpoints?: { mcp?: string };
    };
    expect(cardJson.authentication?.provider).toBe('supabase');
    expect(cardJson.authentication?.registrationEndpoint).toBeUndefined();
    expect(cardJson.endpoints?.mcp).toBe('/api/mcp');

    const agentsRes = await fetch(`${baseUrl}/agents.json`);
    expect(agentsRes.status).toBe(200);
    const agentsJson = (await agentsRes.json()) as {
      endpoints?: { mcp_rpc?: string };
    };
    expect(agentsJson.endpoints?.mcp_rpc).toBe('/api/mcp');
  });

  it('supports custom module & tool authoring, MCP JSON-RPC, and A2A tasks for authenticated human users', async () => {
    const suffix = Date.now().toString(36);

    const unauth = await fetch(`${baseUrl}/api/agent-os/modules`);
    expect(unauth.status).toBe(401);

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${testUserToken}`,
    };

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

    const listModsRes = await fetch(`${baseUrl}/api/agent-os/modules`, { headers: authHeaders });
    const listModsJson = (await listModsRes.json()) as {
      modules: { slug: string; records: { title?: string }[] }[];
    };
    const createdMod = listModsJson.modules.find((m) => m.slug === `bounty-queue-${suffix}`);
    expect(createdMod?.records.some((r) => r.title === 'Ship MCP Federation')).toBe(true);

    const a2aRes = await fetch(`${baseUrl}/api/a2a/tasks`, {
      method: 'POST',
      headers: authHeaders,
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
