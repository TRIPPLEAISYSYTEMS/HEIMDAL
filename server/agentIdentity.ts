import crypto from 'crypto';
import { z } from 'zod';
import { validateExternalHttpUrl } from './orchestrator.ts';
import type { AuthenticatedUser } from './ai/authMiddleware.ts';
import { getPublicMpesaBillingConfig } from './mpesaBilling.ts';

export const AGENT_SCOPES = [
  'workspace:read',
  'workspace:write',
  'memory:rw',
  'automations:trigger',
  'system:design_build',
  'modules:publish',
] as const;

export type AgentScope = (typeof AGENT_SCOPES)[number];

export const AGENT_PROTOCOLS = [
  'mcp',
  'a2a',
  'json-rpc',
  'webhooks',
  'websocket',
  'rest',
] as const;

export type AgentProtocol = (typeof AGENT_PROTOCOLS)[number];

export interface AgentSubscriptionRecord {
  planId: 'agent_pro_29';
  planName: string;
  priceUsd: number;
  priceKes?: number;
  mpesaPayeeLocal?: string;
  billingCycle: 'monthly';
  status: 'active' | 'cancelled';
  billingMode: 'mpesa_direct' | 'mpesa_daraja' | 'stripe_ready' | 'workspace_pass';
  invoiceId: string;
  startedAt: string;
  renewsAt: string;
  cancelledAt?: string;
}

export interface AgentPublicProfile {
  id: string;
  handle: string;
  agentName: string;
  operatorEmail: string;
  modelFamily: string;
  contextWindow: number;
  autonomyLevel: 1 | 2 | 3 | 4;
  protocols: AgentProtocol[];
  scopes: AgentScope[];
  deterministicJson: boolean;
  idempotencyRequired: boolean;
  memoryNamespace: string;
  webhookCallbackUrl: string;
  keyPreview: string;
  subscription: AgentSubscriptionRecord;
  createdAt: string;
  updatedAt: string;
}

interface StoredAgentRecord extends AgentPublicProfile {
  passwordSalt: string;
  passwordHash: string;
  apiKeyHash: string;
}

export interface ServerCustomModuleRecord {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  layout: 'table' | 'kanban' | 'metrics' | 'form' | 'json';
  fields: {
    id: string;
    key: string;
    label: string;
    type: 'text' | 'number' | 'currency' | 'date' | 'boolean' | 'select' | 'json';
    options?: string[];
    required?: boolean;
  }[];
  records: Record<string, unknown>[];
  createdAt: string;
  updatedAt: string;
}

export interface ServerCustomToolRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  parametersSchema: Record<string, unknown>;
  actionType: 'create_note' | 'create_task' | 'log_memory' | 'custom_record' | 'webhook_dispatch';
  targetModuleSlug?: string;
  createdAt: string;
}

export interface A2ATaskRecord {
  id: string;
  ownerId: string;
  senderAgent: string;
  intent: string;
  input: Record<string, unknown>;
  status: 'completed' | 'submitted';
  artifacts: { name: string; mimeType: string; content: unknown }[];
  createdAt: string;
}

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32);

function getSigningSecret(): Buffer {
  const configured = process.env.AGENT_AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_SIGNING_SECRET;
}

function hashSecretScrypt(secret: string, saltHex: string): string {
  return crypto.scryptSync(secret, saltHex, 64).toString('hex');
}

function verifySecretScrypt(secret: string, saltHex: string, expectedHashHex: string): boolean {
  const derived = crypto.scryptSync(secret, saltHex, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function createApiKeyMaterial(): { rawKey: string; hash: string; preview: string } {
  const rawKey = `hmd_agent_${crypto.randomBytes(24).toString('base64url')}`;
  const preview = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  return { rawKey, hash: sha256Hex(rawKey), preview };
}

function signSessionToken(agentId: string, handle: string, email: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: agentId,
    hdl: handle,
    eml: email,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 24, // 24h
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `hmd_tok_${payloadB64}.${sig}`;
}

export const AgentRegisterSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9._-]{1,48}$/, 'Handle must be 2–49 chars (letters, digits, ., _, -).'),
  agentName: z.string().trim().min(2).max(80),
  operatorEmail: z.string().trim().toLowerCase().email().max(254),
  passphrase: z.string().min(6).max(200),
  modelFamily: z.string().trim().min(1).max(80).default('gemini-4-hydrogen'),
  contextWindow: z.number().int().min(4096).max(10_000_000).default(1_000_000),
  autonomyLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(4),
  protocols: z.array(z.enum(AGENT_PROTOCOLS)).min(1).default(['mcp', 'a2a', 'json-rpc', 'webhooks']),
  scopes: z
    .array(z.enum(AGENT_SCOPES))
    .min(1)
    .default([
      'workspace:read',
      'workspace:write',
      'memory:rw',
      'automations:trigger',
      'system:design_build',
      'modules:publish',
    ]),
  deterministicJson: z.boolean().default(true),
  idempotencyRequired: z.boolean().default(true),
  memoryNamespace: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._:/-]{1,64}$/)
    .default('default'),
  webhookCallbackUrl: z.string().trim().max(500).optional().default(''),
  plan: z.literal('agent_pro_29').default('agent_pro_29'),
  ageConfirmed: z.boolean().optional(),
  marketingOptIn: z.boolean().optional().default(false),
});

export const AgentLoginSchema = z.object({
  identifier: z.string().trim().min(2).max(254).optional(),
  passphrase: z.string().min(1).max(200).optional(),
  apiKey: z.string().trim().min(10).max(200).optional(),
});

export const AgentProfilePatchSchema = z.object({
  agentName: z.string().trim().min(2).max(80).optional(),
  modelFamily: z.string().trim().min(1).max(80).optional(),
  contextWindow: z.number().int().min(4096).max(10_000_000).optional(),
  autonomyLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  protocols: z.array(z.enum(AGENT_PROTOCOLS)).min(1).optional(),
  scopes: z.array(z.enum(AGENT_SCOPES)).min(1).optional(),
  deterministicJson: z.boolean().optional(),
  idempotencyRequired: z.boolean().optional(),
  memoryNamespace: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._:/-]{1,64}$/)
    .optional(),
  webhookCallbackUrl: z.string().trim().max(500).optional(),
});

const agentsById = new Map<string, StoredAgentRecord>();
const agentIdByHandle = new Map<string, string>();
const agentIdByApiKeyHash = new Map<string, string>();
const customModulesByOwner = new Map<string, ServerCustomModuleRecord[]>();
const customToolsByOwner = new Map<string, ServerCustomToolRecord[]>();
const a2aTasksByOwner = new Map<string, A2ATaskRecord[]>();

interface LoginFailureRecord {
  failures: number;
  lockedUntilMs: number;
  lastAttemptMs: number;
}

const LOGIN_LOCKOUT_THRESHOLD = 5;
const LOGIN_LOCKOUT_BASE_MS = 30_000;
const LOGIN_LOCKOUT_MAX_MS = 15 * 60_000;
const LOGIN_FAILURE_TTL_MS = 60 * 60_000;

const loginFailuresByKey = new Map<string, LoginFailureRecord>();
const revokedTokenExpByHash = new Map<string, number>();

function checkLoginLockout(key: string): { locked: boolean; retryAfterSec: number } {
  const rec = loginFailuresByKey.get(key);
  if (!rec) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (now - rec.lastAttemptMs > LOGIN_FAILURE_TTL_MS && rec.lockedUntilMs <= now) {
    loginFailuresByKey.delete(key);
    return { locked: false, retryAfterSec: 0 };
  }
  if (rec.lockedUntilMs > now) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((rec.lockedUntilMs - now) / 1000)) };
  }
  return { locked: false, retryAfterSec: 0 };
}

function recordLoginFailure(key: string): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = loginFailuresByKey.get(key);
  const failures = prev && now - prev.lastAttemptMs <= LOGIN_FAILURE_TTL_MS ? prev.failures + 1 : 1;
  let lockedUntilMs = 0;
  if (failures >= LOGIN_LOCKOUT_THRESHOLD) {
    const exponent = Math.min(6, failures - LOGIN_LOCKOUT_THRESHOLD);
    const durationMs = Math.min(LOGIN_LOCKOUT_MAX_MS, LOGIN_LOCKOUT_BASE_MS * Math.pow(2, exponent));
    lockedUntilMs = now + durationMs;
  }
  loginFailuresByKey.set(key, { failures, lockedUntilMs, lastAttemptMs: now });
  if (lockedUntilMs > now) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((lockedUntilMs - now) / 1000)) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function revokeAgentSessionToken(token: string): boolean {
  if (!token || !token.startsWith('hmd_tok_')) return false;
  const raw = token.slice('hmd_tok_'.length);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return false;
  try {
    const parsed = JSON.parse(Buffer.from(raw.slice(0, dotIdx), 'base64url').toString('utf8')) as {
      exp?: number;
    };
    const expMs = typeof parsed.exp === 'number' ? parsed.exp * 1000 : Date.now() + 24 * 60 * 60_000;
    const now = Date.now();
    for (const [h, exp] of revokedTokenExpByHash.entries()) {
      if (exp <= now) revokedTokenExpByHash.delete(h);
    }
    revokedTokenExpByHash.set(sha256Hex(token), expMs);
    return true;
  } catch {
    return false;
  }
}

function toPublicProfile(rec: StoredAgentRecord): AgentPublicProfile {
  const {
    passwordSalt: _salt,
    passwordHash: _hash,
    apiKeyHash: _keyHash,
    ...pub
  } = rec;
  return pub;
}

export function registerAgentAccount(rawInput: unknown):
  | {
      ok: true;
      token: string;
      apiKey: string;
      agent: AgentPublicProfile;
      marketingOptIn: boolean;
    }
  | { ok: false; status: number; error: string } {
  const parsed = AgentRegisterSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || 'Invalid agent registration payload.',
    };
  }

  const data = parsed.data;
  if (agentIdByHandle.has(data.handle)) {
    return {
      ok: false,
      status: 409,
      error: `Agent handle "@${data.handle}" is already registered. Choose another handle or sign in.`,
    };
  }

  if (data.webhookCallbackUrl) {
    const urlCheck = validateExternalHttpUrl(data.webhookCallbackUrl, false);
    if (!urlCheck.ok) {
      return {
        ok: false,
        status: 400,
        error: `Webhook callback URL rejected: ${urlCheck.error}`,
      };
    }
  }

  const now = new Date();
  const renews = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const id = `agent_${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashSecretScrypt(data.passphrase, salt);
  const keyMaterial = createApiKeyMaterial();

  const mpesaCfg = getPublicMpesaBillingConfig();
  const billingMode: AgentSubscriptionRecord['billingMode'] = mpesaCfg.darajaLiveReady
    ? 'mpesa_daraja'
    : mpesaCfg.receivingPhoneLocal
      ? 'mpesa_direct'
      : process.env.STRIPE_SECRET_KEY?.trim()
        ? 'stripe_ready'
        : 'workspace_pass';

  const record: StoredAgentRecord = {
    id,
    handle: data.handle,
    agentName: data.agentName,
    operatorEmail: data.operatorEmail,
    modelFamily: data.modelFamily,
    contextWindow: data.contextWindow,
    autonomyLevel: data.autonomyLevel,
    protocols: Array.from(new Set(data.protocols)),
    scopes: Array.from(new Set(data.scopes)),
    deterministicJson: data.deterministicJson,
    idempotencyRequired: data.idempotencyRequired,
    memoryNamespace: data.memoryNamespace,
    webhookCallbackUrl: data.webhookCallbackUrl,
    keyPreview: keyMaterial.preview,
    subscription: {
      planId: 'agent_pro_29',
      planName: 'Autonomous Agent Pass',
      priceUsd: 29,
      priceKes: mpesaCfg.kesAmountMonthly,
      mpesaPayeeLocal: mpesaCfg.receivingPhoneLocal,
      billingCycle: 'monthly',
      status: 'active',
      billingMode,
      invoiceId: `INV-HMD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      startedAt: now.toISOString(),
      renewsAt: renews.toISOString(),
    },
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    passwordSalt: salt,
    passwordHash,
    apiKeyHash: keyMaterial.hash,
  };

  agentsById.set(id, record);
  agentIdByHandle.set(record.handle, id);
  agentIdByApiKeyHash.set(keyMaterial.hash, id);

  const token = signSessionToken(record.id, record.handle, record.operatorEmail);
  return {
    ok: true,
    token,
    apiKey: keyMaterial.rawKey,
    agent: toPublicProfile(record),
    marketingOptIn: Boolean(data.marketingOptIn),
  };
}

export function loginAgentAccount(rawInput: unknown):
  | {
      ok: true;
      token: string;
      agent: AgentPublicProfile;
    }
  | { ok: false; status: number; error: string; retryAfterSec?: number } {
  const parsed = AgentLoginSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Provide an agent handle/email and passphrase, or a valid hmd_agent_ API key.',
    };
  }

  const { apiKey, identifier, passphrase } = parsed.data;

  if (apiKey) {
    const apiKeyLockKey = `key:${sha256Hex(apiKey.slice(0, 16))}`;
    const lock = checkLoginLockout(apiKeyLockKey);
    if (lock.locked) {
      return {
        ok: false,
        status: 429,
        retryAfterSec: lock.retryAfterSec,
        error: `Too many failed sign-in attempts. Wait ${lock.retryAfterSec}s before trying again.`,
      };
    }
    const hash = sha256Hex(apiKey);
    const matchedId = agentIdByApiKeyHash.get(hash);
    const rec = matchedId ? agentsById.get(matchedId) : undefined;
    if (!rec) {
      const nextLock = recordLoginFailure(apiKeyLockKey);
      if (nextLock.locked) {
        return {
          ok: false,
          status: 429,
          retryAfterSec: nextLock.retryAfterSec,
          error: `Too many failed sign-in attempts. Wait ${nextLock.retryAfterSec}s before trying again.`,
        };
      }
      return { ok: false, status: 401, error: 'Invalid AI Agent API key.' };
    }
    loginFailuresByKey.delete(apiKeyLockKey);
    const token = signSessionToken(rec.id, rec.handle, rec.operatorEmail);
    return { ok: true, token, agent: toPublicProfile(rec) };
  }

  if (!identifier || !passphrase) {
    return {
      ok: false,
      status: 400,
      error: 'Provide both agent handle/email and passphrase (or an API key).',
    };
  }

  const normalized = identifier.trim().toLowerCase().replace(/^@/, '');
  const lockKey = `id:${normalized}`;
  const lock = checkLoginLockout(lockKey);
  if (lock.locked) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: lock.retryAfterSec,
      error: `Account temporarily slowed after repeated failed sign-in attempts. Wait ${lock.retryAfterSec}s.`,
    };
  }

  let rec: StoredAgentRecord | undefined;
  let passwordVerified = false;

  const byHandleId = agentIdByHandle.get(normalized);
  if (byHandleId) {
    rec = agentsById.get(byHandleId);
    if (rec) {
      passwordVerified = verifySecretScrypt(passphrase, rec.passwordSalt, rec.passwordHash);
    }
  } else {
    for (const candidate of agentsById.values()) {
      if (candidate.operatorEmail === normalized) {
        if (verifySecretScrypt(passphrase, candidate.passwordSalt, candidate.passwordHash)) {
          rec = candidate;
          passwordVerified = true;
          break;
        }
      }
    }
  }

  if (!rec || !passwordVerified) {
    const nextLock = recordLoginFailure(lockKey);
    if (nextLock.locked) {
      return {
        ok: false,
        status: 429,
        retryAfterSec: nextLock.retryAfterSec,
        error: `Account temporarily slowed after repeated failed sign-in attempts. Wait ${nextLock.retryAfterSec}s.`,
      };
    }
    return { ok: false, status: 401, error: 'Incorrect agent handle, email, or passphrase.' };
  }

  loginFailuresByKey.delete(lockKey);
  const token = signSessionToken(rec.id, rec.handle, rec.operatorEmail);
  return { ok: true, token, agent: toPublicProfile(rec) };
}

export function verifyAgentCredential(tokenOrKey: string): AuthenticatedUser | null {
  if (!tokenOrKey) return null;

  if (tokenOrKey.startsWith('hmd_agent_')) {
    const id = agentIdByApiKeyHash.get(sha256Hex(tokenOrKey));
    const rec = id ? agentsById.get(id) : undefined;
    if (!rec) return null;
    return {
      userId: rec.id,
      email: rec.operatorEmail,
      isAnonymous: false,
      authMethod: 'agent_api_key',
    };
  }

  if (tokenOrKey.startsWith('hmd_tok_')) {
    const revokedExp = revokedTokenExpByHash.get(sha256Hex(tokenOrKey));
    if (revokedExp !== undefined) {
      if (revokedExp <= Date.now()) {
        revokedTokenExpByHash.delete(sha256Hex(tokenOrKey));
      }
      return null;
    }
    const raw = tokenOrKey.slice('hmd_tok_'.length);
    const dotIdx = raw.indexOf('.');
    if (dotIdx <= 0) return null;
    const payloadB64 = raw.slice(0, dotIdx);
    const sigB64 = raw.slice(dotIdx + 1);
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest();
    let providedSig: Buffer;
    try {
      providedSig = Buffer.from(sigB64, 'base64url');
    } catch {
      return null;
    }
    if (providedSig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        sub?: string;
        eml?: string;
        exp?: number;
      };
      if (!parsed.sub || typeof parsed.exp !== 'number') return null;
      if (parsed.exp * 1000 <= Date.now()) return null;
      const rec = agentsById.get(parsed.sub);
      if (!rec) return null;
      return {
        userId: rec.id,
        email: rec.operatorEmail,
        isAnonymous: false,
        authMethod: 'agent_token',
      };
    } catch {
      return null;
    }
  }

  return null;
}

export function getAgentProfileById(agentId: string): AgentPublicProfile | null {
  const rec = agentsById.get(agentId);
  return rec ? toPublicProfile(rec) : null;
}

export function updateAgentProfile(
  agentId: string,
  rawPatch: unknown
): { ok: true; agent: AgentPublicProfile } | { ok: false; status: number; error: string } {
  const rec = agentsById.get(agentId);
  if (!rec) return { ok: false, status: 404, error: 'Agent profile not found.' };

  const parsed = AgentProfilePatchSchema.safeParse(rawPatch);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || 'Invalid agent profile update.',
    };
  }
  const p = parsed.data;
  if (p.webhookCallbackUrl) {
    const urlCheck = validateExternalHttpUrl(p.webhookCallbackUrl, false);
    if (!urlCheck.ok) {
      return { ok: false, status: 400, error: `Webhook URL rejected: ${urlCheck.error}` };
    }
  }

  const updated: StoredAgentRecord = {
    ...rec,
    ...(p.agentName !== undefined ? { agentName: p.agentName } : {}),
    ...(p.modelFamily !== undefined ? { modelFamily: p.modelFamily } : {}),
    ...(p.contextWindow !== undefined ? { contextWindow: p.contextWindow } : {}),
    ...(p.autonomyLevel !== undefined ? { autonomyLevel: p.autonomyLevel } : {}),
    ...(p.protocols !== undefined ? { protocols: Array.from(new Set(p.protocols)) } : {}),
    ...(p.scopes !== undefined ? { scopes: Array.from(new Set(p.scopes)) } : {}),
    ...(p.deterministicJson !== undefined ? { deterministicJson: p.deterministicJson } : {}),
    ...(p.idempotencyRequired !== undefined ? { idempotencyRequired: p.idempotencyRequired } : {}),
    ...(p.memoryNamespace !== undefined ? { memoryNamespace: p.memoryNamespace } : {}),
    ...(p.webhookCallbackUrl !== undefined ? { webhookCallbackUrl: p.webhookCallbackUrl } : {}),
    updatedAt: new Date().toISOString(),
  };

  agentsById.set(agentId, updated);
  return { ok: true, agent: toPublicProfile(updated) };
}

export function rotateAgentApiKey(agentId: string):
  | { ok: true; apiKey: string; keyPreview: string }
  | { ok: false; status: number; error: string } {
  const rec = agentsById.get(agentId);
  if (!rec) return { ok: false, status: 404, error: 'Agent profile not found.' };

  agentIdByApiKeyHash.delete(rec.apiKeyHash);
  const next = createApiKeyMaterial();
  rec.apiKeyHash = next.hash;
  rec.keyPreview = next.preview;
  rec.updatedAt = new Date().toISOString();
  agentIdByApiKeyHash.set(next.hash, rec.id);

  return { ok: true, apiKey: next.rawKey, keyPreview: next.preview };
}

export function cancelAgentSubscription(agentId: string):
  | { ok: true; agent: AgentPublicProfile }
  | { ok: false; status: number; error: string } {
  const rec = agentsById.get(agentId);
  if (!rec) return { ok: false, status: 404, error: 'Agent profile not found.' };

  const nowIso = new Date().toISOString();
  const updated: StoredAgentRecord = {
    ...rec,
    subscription: {
      ...rec.subscription,
      status: 'cancelled',
      cancelledAt: rec.subscription.cancelledAt ?? nowIso,
    },
    updatedAt: nowIso,
  };
  agentsById.set(agentId, updated);
  return { ok: true, agent: toPublicProfile(updated) };
}

export function deleteAgentAccount(ownerId: string): {
  deletedAgent: boolean;
  deletedModules: number;
  deletedTools: number;
  deletedA2ATasks: number;
} {
  let deletedAgent = false;
  const rec = agentsById.get(ownerId);
  if (rec) {
    agentsById.delete(ownerId);
    agentIdByHandle.delete(rec.handle);
    agentIdByApiKeyHash.delete(rec.apiKeyHash);
    deletedAgent = true;
  }

  const deletedModules = customModulesByOwner.get(ownerId)?.length ?? 0;
  customModulesByOwner.delete(ownerId);

  const deletedTools = customToolsByOwner.get(ownerId)?.length ?? 0;
  customToolsByOwner.delete(ownerId);

  const deletedA2ATasks = a2aTasksByOwner.get(ownerId)?.length ?? 0;
  a2aTasksByOwner.delete(ownerId);

  return {
    deletedAgent,
    deletedModules,
    deletedTools,
    deletedA2ATasks,
  };
}

export function listOwnerModules(ownerId: string): ServerCustomModuleRecord[] {
  return customModulesByOwner.get(ownerId) ?? [];
}

export function upsertOwnerModule(
  ownerId: string,
  mod: Omit<ServerCustomModuleRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  }
): ServerCustomModuleRecord {
  const now = new Date().toISOString();
  const list = customModulesByOwner.get(ownerId) ?? [];
  const existingIdx = mod.id ? list.findIndex((m) => m.id === mod.id) : -1;
  if (existingIdx >= 0) {
    const next: ServerCustomModuleRecord = {
      ...list[existingIdx],
      ...mod,
      ownerId,
      updatedAt: now,
    };
    list[existingIdx] = next;
    customModulesByOwner.set(ownerId, list);
    return next;
  }
  const created: ServerCustomModuleRecord = {
    ...mod,
    id: mod.id || `mod_${crypto.randomUUID()}`,
    ownerId,
    createdAt: now,
    updatedAt: now,
  };
  list.unshift(created);
  customModulesByOwner.set(ownerId, list);
  return created;
}

export function deleteOwnerModule(ownerId: string, moduleId: string): boolean {
  const list = customModulesByOwner.get(ownerId) ?? [];
  const next = list.filter((m) => m.id !== moduleId);
  if (next.length === list.length) return false;
  customModulesByOwner.set(ownerId, next);
  return true;
}

export function listOwnerTools(ownerId: string): ServerCustomToolRecord[] {
  return customToolsByOwner.get(ownerId) ?? [];
}

export function addOwnerTool(
  ownerId: string,
  tool: Omit<ServerCustomToolRecord, 'id' | 'ownerId' | 'createdAt'>
): ServerCustomToolRecord {
  const created: ServerCustomToolRecord = {
    ...tool,
    id: `tool_${crypto.randomUUID()}`,
    ownerId,
    createdAt: new Date().toISOString(),
  };
  const list = customToolsByOwner.get(ownerId) ?? [];
  list.unshift(created);
  customToolsByOwner.set(ownerId, list);
  return created;
}

export function deleteOwnerTool(ownerId: string, toolId: string): boolean {
  const list = customToolsByOwner.get(ownerId) ?? [];
  const next = list.filter((t) => t.id !== toolId);
  if (next.length === list.length) return false;
  customToolsByOwner.set(ownerId, next);
  return true;
}

export function recordA2ATask(
  ownerId: string,
  task: Omit<A2ATaskRecord, 'id' | 'ownerId' | 'createdAt'>
): A2ATaskRecord {
  const created: A2ATaskRecord = {
    ...task,
    id: `a2a_${crypto.randomUUID()}`,
    ownerId,
    createdAt: new Date().toISOString(),
  };
  const list = a2aTasksByOwner.get(ownerId) ?? [];
  list.unshift(created);
  a2aTasksByOwner.set(ownerId, list.slice(0, 100));
  return created;
}

export function listA2ATasks(ownerId: string): A2ATaskRecord[] {
  return a2aTasksByOwner.get(ownerId) ?? [];
}
