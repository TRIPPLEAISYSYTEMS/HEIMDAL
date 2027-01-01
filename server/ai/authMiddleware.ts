import crypto from 'crypto';
import type express from 'express';
import type http from 'http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedUser {
  userId: string;
  email?: string;
  isAnonymous: boolean;
  authMethod: 'supabase_jwt' | 'test_token' | 'device_token';
}

export interface AuthenticatedRequest extends express.Request {
  authUser?: AuthenticatedUser;
}

export type TokenVerifier = (token: string) => Promise<AuthenticatedUser | null>;

interface RateBucket {
  count: number;
  resetAt: number;
}

interface WsTicketRecord {
  userId: string;
  email?: string;
  authMethod: AuthenticatedUser['authMethod'];
  expiresAt: number;
}

export type SupabaseKeyRole = 'anon' | 'service_role' | 'unknown' | 'missing';

export interface SupabaseAuthConfigStatus {
  configured: boolean;
  hasUrl: boolean;
  adminClientReady: boolean;
  serviceRoleKeyStatus: 'missing' | 'service_role' | 'anon_misplaced' | 'unknown';
  anonKeyStatus: 'missing' | 'anon' | 'service_role_misplaced' | 'unknown';
  warnings: string[];
}

let cachedSupabaseVerifierClient: SupabaseClient | null | undefined;
let cachedSupabaseAdminClient: SupabaseClient | null | undefined;
let loggedSupabaseConfigWarnings = false;

export function classifySupabaseKeyRole(key: string): SupabaseKeyRole {
  const trimmed = key.trim();
  if (!trimmed) return 'missing';
  if (trimmed.startsWith('sb_publishable_')) return 'anon';
  if (trimmed.startsWith('sb_secret_')) return 'service_role';

  const parts = trimmed.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as {
        role?: unknown;
      };
      if (payload.role === 'anon') return 'anon';
      if (payload.role === 'service_role') return 'service_role';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

function getSupabaseServerConfig(): {
  url: string;
  verificationKey: string;
  serviceRoleKey: string;
  anonKey: string;
} {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return {
    url,
    verificationKey: serviceRoleKey || anonKey,
    serviceRoleKey,
    anonKey,
  };
}

export function getSupabaseAuthConfigStatus(): SupabaseAuthConfigStatus {
  const { url, verificationKey, serviceRoleKey, anonKey } = getSupabaseServerConfig();
  const srRole = classifySupabaseKeyRole(serviceRoleKey);
  const anonRole = classifySupabaseKeyRole(anonKey);
  const warnings: string[] = [];

  let serviceRoleKeyStatus: SupabaseAuthConfigStatus['serviceRoleKeyStatus'] = 'missing';
  if (srRole === 'service_role') {
    serviceRoleKeyStatus = 'service_role';
  } else if (srRole === 'anon') {
    serviceRoleKeyStatus = 'anon_misplaced';
    warnings.push(
      'SUPABASE_SERVICE_ROLE_KEY appears to contain a Supabase anon/publishable key instead of the service_role/secret key. Admin operations (account deletion, privacy sync, AI usage logging) are disabled until corrected in AWS Secrets Manager (heimdal/prod/env).'
    );
  } else if (srRole === 'unknown') {
    serviceRoleKeyStatus = 'unknown';
  }

  let anonKeyStatus: SupabaseAuthConfigStatus['anonKeyStatus'] = 'missing';
  if (anonRole === 'anon') {
    anonKeyStatus = 'anon';
  } else if (anonRole === 'service_role') {
    anonKeyStatus = 'service_role_misplaced';
    warnings.push(
      'SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY appears to contain a Supabase service_role/secret key. Rotate the service_role key immediately if it was ever placed in a browser/frontend variable.'
    );
  } else if (anonRole === 'unknown') {
    anonKeyStatus = 'unknown';
  }

  const adminClientReady = Boolean(
    url && serviceRoleKey && serviceRoleKeyStatus !== 'anon_misplaced'
  );

  return {
    configured: Boolean(url && verificationKey),
    hasUrl: Boolean(url),
    adminClientReady,
    serviceRoleKeyStatus,
    anonKeyStatus,
    warnings,
  };
}

export function logSupabaseConfigCheck(): void {
  if (loggedSupabaseConfigWarnings) return;
  loggedSupabaseConfigWarnings = true;
  const status = getSupabaseAuthConfigStatus();
  if (!status.configured) {
    console.warn(
      '[heimdal] Supabase server auth is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY).'
    );
    return;
  }
  for (const warning of status.warnings) {
    console.warn(`[heimdal] ${warning}`);
  }
}

export function resetSupabaseAuthClientsForTests(): void {
  cachedSupabaseVerifierClient = undefined;
  cachedSupabaseAdminClient = undefined;
  loggedSupabaseConfigWarnings = false;
}

export function isSupabaseAuthConfigured(): boolean {
  const { url, verificationKey } = getSupabaseServerConfig();
  return Boolean(url && verificationKey);
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedSupabaseAdminClient !== undefined) {
    return cachedSupabaseAdminClient;
  }
  const { url, serviceRoleKey } = getSupabaseServerConfig();
  if (!url || !serviceRoleKey) {
    cachedSupabaseAdminClient = null;
    return null;
  }
  if (classifySupabaseKeyRole(serviceRoleKey) === 'anon') {
    logSupabaseConfigCheck();
    cachedSupabaseAdminClient = null;
    return null;
  }
  cachedSupabaseAdminClient = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedSupabaseAdminClient;
}

function getSupabaseVerifierClient(): SupabaseClient | null {
  if (cachedSupabaseVerifierClient !== undefined) {
    return cachedSupabaseVerifierClient;
  }
  const { url, verificationKey } = getSupabaseServerConfig();
  if (!url || !verificationKey) {
    cachedSupabaseVerifierClient = null;
    return null;
  }
  logSupabaseConfigCheck();
  cachedSupabaseVerifierClient = createClient(url, verificationKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedSupabaseVerifierClient;
}

export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  if (!token || token.length > 8192) return null;
  return token;
}

export function isGuestRequest(req: Pick<http.IncomingMessage, 'headers'>): boolean {
  const raw = req.headers['x-heimdal-guest'];
  if (typeof raw !== 'string') return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

export function getClientIp(req: http.IncomingMessage): string {
  const forwarded =
    typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : '';
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

export async function verifySupabaseAccessToken(
  token: string
): Promise<AuthenticatedUser | null> {
  const client = getSupabaseVerifierClient();
  if (!client) {
    return null;
  }
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.id) {
      return null;
    }
    const u = data.user as {
      id: string;
      email?: string;
      is_anonymous?: boolean;
      app_metadata?: Record<string, unknown>;
    };
    const isAnonymous =
      u.is_anonymous === true || u.app_metadata?.provider === 'anonymous';
    if (isAnonymous) {
      return {
        userId: u.id,
        email: u.email,
        isAnonymous: true,
        authMethod: 'supabase_jwt',
      };
    }
    return {
      userId: u.id,
      email: u.email,
      isAnonymous: false,
      authMethod: 'supabase_jwt',
    };
  } catch {
    return null;
  }
}

export interface AuthMiddlewareOptions {
  verifyToken?: TokenVerifier;
  allowLocalDevWithoutSupabase?: boolean;
}

export function createRequireAuthMiddleware(options: AuthMiddlewareOptions = {}) {
  const verifier: TokenVerifier = options.verifyToken ?? verifySupabaseAccessToken;

  return async (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ): Promise<void> => {
    if (isGuestRequest(req)) {
      res.status(403).json({
        error:
          'Guest mode cannot access server-side cloud AI or provider credentials. Sign in with your account first.',
        code: 'guest_mode_denied',
      });
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error: 'Authentication required. Provide a valid session bearer token.',
        code: 'auth_required',
      });
      return;
    }

    const usingDefaultVerifier = !options.verifyToken;
    if (usingDefaultVerifier && !isSupabaseAuthConfigured()) {
      res.status(503).json({
        error:
          'Server session verification is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY). Your key can still stay saved locally on this device.',
        code: 'auth_not_configured',
      });
      return;
    }

    const verified = await verifier(token);
    if (!verified) {
      res.status(401).json({
        error: 'Invalid or expired session token. Please sign in again.',
        code: 'invalid_token',
      });
      return;
    }

    if (verified.isAnonymous) {
      res.status(403).json({
        error: 'Anonymous sessions are not permitted to invoke cloud AI providers.',
        code: 'guest_mode_denied',
      });
      return;
    }

    req.authUser = verified;
    next();
  };
}

export function createDualRateLimiter(
  perUserLimit: number,
  perIpLimit: number,
  windowMs: number
) {
  const userBuckets = new Map<string, RateBucket>();
  const ipBuckets = new Map<string, RateBucket>();

  const prune = (buckets: Map<string, RateBucket>, now: number) => {
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  };

  const interval = setInterval(() => {
    const now = Date.now();
    prune(userBuckets, now);
    prune(ipBuckets, now);
  }, windowMs);
  interval.unref?.();

  const checkBucket = (
    buckets: Map<string, RateBucket>,
    key: string,
    limit: number,
    now: number
  ): { allowed: boolean; retryAfterSec: number } => {
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (existing.count >= limit) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };

  return (
    userId: string | undefined,
    ip: string
  ): { allowed: boolean; retryAfterSec: number; scope: 'user' | 'ip' } => {
    const now = Date.now();
    const ipRes = checkBucket(ipBuckets, `ip:${ip}`, perIpLimit, now);
    if (!ipRes.allowed) {
      return { ...ipRes, scope: 'ip' };
    }
    if (userId) {
      const userRes = checkBucket(userBuckets, `user:${userId}`, perUserLimit, now);
      if (!userRes.allowed) {
        return { ...userRes, scope: 'user' };
      }
    }
    return { allowed: true, retryAfterSec: 0, scope: 'user' };
  };
}

export class WsTicketStore {
  private readonly tickets = new Map<string, WsTicketRecord>();
  private readonly ttlMs: number;

  constructor(ttlMs = 45_000) {
    this.ttlMs = ttlMs;
  }

  issue(user: AuthenticatedUser): { ticket: string; expiresAt: string } {
    const now = Date.now();
    for (const [key, rec] of this.tickets.entries()) {
      if (rec.expiresAt <= now) {
        this.tickets.delete(key);
      }
    }
    const ticket = crypto.randomBytes(24).toString('base64url');
    const expiresAt = now + this.ttlMs;
    this.tickets.set(ticket, {
      userId: user.userId,
      email: user.email,
      authMethod: user.authMethod,
      expiresAt,
    });
    return {
      ticket,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  consume(ticket: string): AuthenticatedUser | null {
    if (!ticket) return null;
    const rec = this.tickets.get(ticket);
    if (!rec) return null;
    this.tickets.delete(ticket);
    if (rec.expiresAt <= Date.now()) {
      return null;
    }
    return {
      userId: rec.userId,
      email: rec.email,
      isAnonymous: false,
      authMethod: rec.authMethod,
    };
  }
}

export function extractWsTicketFromReq(req: http.IncomingMessage): string | null {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const ticket = url.searchParams.get('ticket');
    return ticket && ticket.length <= 256 ? ticket : null;
  } catch {
    return null;
  }
}
