import express from 'express';
import { z } from 'zod';
import {
  addOwnerTool,
  cancelAgentSubscription,
  deleteOwnerModule,
  deleteOwnerTool,
  getAgentProfileById,
  listA2ATasks,
  listOwnerModules,
  listOwnerTools,
  loginAgentAccount,
  recordA2ATask,
  registerAgentAccount,
  revokeAgentSessionToken,
  rotateAgentApiKey,
  updateAgentProfile,
  upsertOwnerModule,
} from './agentIdentity.ts';
import { initializeCommPrefsForNewAccount } from './accountPrivacyRouter.ts';
import { AGENT_FUNCTION_DECLARATIONS } from './agentTools.ts';
import { getProvidersWithStatus } from './agentService.ts';
import { extractBearerToken, type AuthenticatedRequest } from './ai/authMiddleware.ts';

const CustomFieldSchema = z.object({
  id: z.string().trim().min(1).max(64),
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_]+$/),
  label: z.string().trim().min(1).max(80),
  type: z.enum(['text', 'number', 'currency', 'date', 'boolean', 'select', 'json']),
  options: z.array(z.string().trim().max(80)).max(30).optional(),
  required: z.boolean().optional(),
});

const CustomModuleInputSchema = z.object({
  id: z.string().trim().max(80).optional(),
  name: z.string().trim().min(1).max(80),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  description: z.string().trim().max(500).default(''),
  layout: z.enum(['table', 'kanban', 'metrics', 'form', 'json']).default('table'),
  fields: z.array(CustomFieldSchema).min(1).max(100),
  records: z.array(z.record(z.string(), z.unknown())).max(500).default([]),
});

const CustomToolInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/, 'Tool name must use lowercase snake_case.'),
  description: z.string().trim().min(3).max(400),
  parametersSchema: z.record(z.string(), z.unknown()).default({ type: 'object', properties: {} }),
  actionType: z
    .enum(['create_note', 'create_task', 'log_memory', 'custom_record', 'webhook_dispatch'])
    .default('custom_record'),
  targetModuleSlug: z.string().trim().max(64).optional(),
});

const A2ATaskInputSchema = z.object({
  senderAgent: z.string().trim().min(1).max(120).default('external-agent'),
  intent: z.string().trim().min(1).max(200),
  input: z.record(z.string(), z.unknown()).default({}),
});

export function createAgentAuthRouter() {
  const router = express.Router();

  router.post('/register', (req, res) => {
    const result = registerAgentAccount(req.body);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    initializeCommPrefsForNewAccount(
      result.agent.id,
      result.agent.operatorEmail,
      result.marketingOptIn
    );
    res.status(201).json({
      ok: true,
      token: result.token,
      apiKey: result.apiKey,
      agent: result.agent,
    });
  });

  router.post('/login', (req, res) => {
    const result = loginAgentAccount(req.body);
    if (!result.ok) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
      }
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      agent: result.agent,
    });
  });

  return router;
}

export function createAgentProtectedAuthRouter() {
  const router = express.Router();

  router.get('/me', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const profile = getAgentProfileById(userId);
    if (!profile) {
      res.json({
        ok: true,
        principalType: 'human',
        userId,
        email: req.authUser?.email ?? '',
        authMethod: req.authUser?.authMethod,
      });
      return;
    }
    res.json({ ok: true, principalType: 'ai_agent', agent: profile });
  });

  router.patch('/me', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const outcome = updateAgentProfile(userId, req.body);
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.json({ ok: true, agent: outcome.agent });
  });

  router.post('/keys/rotate', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const outcome = rotateAgentApiKey(userId);
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.json({ ok: true, apiKey: outcome.apiKey, keyPreview: outcome.keyPreview });
  });

  router.post('/subscription/cancel', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const outcome = cancelAgentSubscription(userId);
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.json({ ok: true, agent: outcome.agent });
  });

  router.post('/logout', (req: AuthenticatedRequest, res) => {
    const token = extractBearerToken(req.headers.authorization);
    const revoked = token ? revokeAgentSessionToken(token) : false;
    res.json({ ok: true, revoked, loggedOutAt: new Date().toISOString() });
  });

  return router;
}

export function createAgentOsRouter() {
  const router = express.Router();

  router.get('/modules', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    res.json({ ok: true, modules: listOwnerModules(ownerId) });
  });

  router.post('/modules', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const parsed = CustomModuleInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid custom module definition.',
      });
      return;
    }
    const saved = upsertOwnerModule(ownerId, parsed.data);
    res.status(201).json({ ok: true, module: saved });
  });

  router.delete('/modules/:id', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const removed = deleteOwnerModule(ownerId, String(req.params.id));
    if (!removed) {
      res.status(404).json({ ok: false, error: 'Custom module not found.' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/tools', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    res.json({ ok: true, tools: listOwnerTools(ownerId) });
  });

  router.post('/tools', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const parsed = CustomToolInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid custom tool definition.',
      });
      return;
    }
    const created = addOwnerTool(ownerId, parsed.data);
    res.status(201).json({ ok: true, tool: created });
  });

  router.delete('/tools/:id', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const removed = deleteOwnerTool(ownerId, String(req.params.id));
    if (!removed) {
      res.status(404).json({ ok: false, error: 'Custom tool not found.' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}

export function createMcpRouter() {
  const router = express.Router();

  router.post('/', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rpcId = body.id ?? 1;
    const method = typeof body.method === 'string' ? body.method : '';
    const params =
      body.params && typeof body.params === 'object' ? (body.params as Record<string, unknown>) : {};

    const customTools = listOwnerTools(ownerId);
    const customModules = listOwnerModules(ownerId);

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: {
            name: 'heimdal-agent-os-mcp',
            version: '2.1.0',
          },
          capabilities: {
            tools: { listChanged: true },
            resources: { listChanged: true },
            prompts: {},
          },
        },
      });
      return;
    }

    if (method === 'tools/list') {
      const builtIn = AGENT_FUNCTION_DECLARATIONS.map((fn) => ({
        name: fn.name,
        description: fn.description,
        inputSchema: { type: 'object', properties: {} },
      }));
      const authored = customTools.map((t) => ({
        name: t.name,
        description: `${t.description} [Agent-Authored · ${t.actionType}]`,
        inputSchema: t.parametersSchema,
      }));
      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          tools: [...authored, ...builtIn],
        },
      });
      return;
    }

    if (method === 'resources/list') {
      const moduleResources = customModules.map((m) => ({
        uri: `heimdal://modules/${m.slug}`,
        name: m.name,
        description: m.description || `Custom ${m.layout} module (${m.records.length} records)`,
        mimeType: 'application/json',
      }));
      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          resources: [
            {
              uri: 'heimdal://system/providers',
              name: 'Configured AI Providers',
              description: 'Live provider connection status and routing matrix',
              mimeType: 'application/json',
            },
            ...moduleResources,
          ],
        },
      });
      return;
    }

    if (method === 'resources/read') {
      const uri = typeof params.uri === 'string' ? params.uri : '';
      if (uri === 'heimdal://system/providers') {
        res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(getProvidersWithStatus(ownerId), null, 2),
              },
            ],
          },
        });
        return;
      }
      const slug = uri.replace('heimdal://modules/', '');
      const mod = customModules.find((m) => m.slug === slug);
      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(mod ?? { error: 'Module not found' }, null, 2),
            },
          ],
        },
      });
      return;
    }

    if (method === 'prompts/list') {
      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          prompts: [
            {
              name: 'design_custom_module',
              description: 'Scaffold a Heimdal custom module schema (up to 100 fields) and starter records.',
            },
            {
              name: 'executive_daily_briefing',
              description: 'Synthesize priority tasks, CRM pipeline, and venture milestones into an action briefing.',
            },
          ],
        },
      });
      return;
    }

    if (method === 'tools/call') {
      const name = typeof params.name === 'string' ? params.name : '';
      const args =
        params.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};

      const customTool = customTools.find((t) => t.name === name);
      if (customTool) {
        if (customTool.actionType === 'custom_record' && customTool.targetModuleSlug) {
          const mod = customModules.find((m) => m.slug === customTool.targetModuleSlug);
          if (mod) {
            const newRec = { id: `rec_${Date.now()}`, ...args, createdAt: new Date().toISOString() };
            mod.records.unshift(newRec);
            upsertOwnerModule(ownerId, mod);
          }
        }
        res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ok: true,
                  tool: customTool.name,
                  actionType: customTool.actionType,
                  arguments: args,
                  executedAt: new Date().toISOString(),
                }),
              },
            ],
          },
        });
        return;
      }

      const builtIn = AGENT_FUNCTION_DECLARATIONS.find((f) => f.name === name);
      if (builtIn) {
        res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ok: true,
                  tool: builtIn.name,
                  queuedForClientSync: true,
                  arguments: args,
                }),
              },
            ],
          },
        });
        return;
      }

      res.status(404).json({
        jsonrpc: '2.0',
        id: rpcId,
        error: { code: -32601, message: `Unknown MCP tool "${name}".` },
      });
      return;
    }

    res.status(400).json({
      jsonrpc: '2.0',
      id: rpcId,
      error: { code: -32601, message: `Unsupported MCP method "${method}".` },
    });
  });

  return router;
}

export function createA2ARouter() {
  const router = express.Router();

  router.get('/tasks', (req: AuthenticatedRequest, res) => {
    res.json({ ok: true, tasks: listA2ATasks(req.authUser!.userId) });
  });

  router.post('/tasks', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const parsed = A2ATaskInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid A2A task payload.',
      });
      return;
    }

    const { senderAgent, intent, input } = parsed.data;
    const modules = listOwnerModules(ownerId);
    const tools = listOwnerTools(ownerId);

    const task = recordA2ATask(ownerId, {
      senderAgent,
      intent,
      input,
      status: 'completed',
      artifacts: [
        {
          name: 'heimdal-agent-os-response.json',
          mimeType: 'application/json',
          content: {
            acknowledgedBy: 'Heimdal Autonomous Agent OS',
            intent,
            customModulesCount: modules.length,
            customToolsCount: tools.length,
            receivedInput: input,
            processedAt: new Date().toISOString(),
          },
        },
      ],
    });

    res.status(201).json({ ok: true, task });
  });

  return router;
}
