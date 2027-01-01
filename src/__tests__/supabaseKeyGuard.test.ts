import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifySupabaseKeyRole,
  getSupabaseAdminClient,
  getSupabaseAuthConfigStatus,
  resetSupabaseAuthClientsForTests,
} from '../../server/ai/authMiddleware';
import { isForbiddenBrowserSupabaseKey } from '../lib/supabase';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

const ENV_KEYS = [
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
] as const;

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  resetSupabaseAuthClientsForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetSupabaseAuthClientsForTests();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe('Supabase key-role guards', () => {
  it('classifies legacy JWT and modern sb_ keys accurately', () => {
    expect(classifySupabaseKeyRole('')).toBe('missing');
    expect(classifySupabaseKeyRole('sb_publishable_demo123')).toBe('anon');
    expect(classifySupabaseKeyRole('sb_secret_demo123')).toBe('service_role');
    expect(classifySupabaseKeyRole(makeFakeJwt({ role: 'anon' }))).toBe('anon');
    expect(classifySupabaseKeyRole(makeFakeJwt({ role: 'service_role' }))).toBe('service_role');
    expect(classifySupabaseKeyRole('not-a-jwt')).toBe('unknown');
  });

  it('refuses to initialize admin client when an anon or publishable key is placed in SUPABASE_SERVICE_ROLE_KEY', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = makeFakeJwt({ role: 'anon' });

    const status = getSupabaseAuthConfigStatus();
    expect(status.configured).toBe(true);
    expect(status.serviceRoleKeyStatus).toBe('anon_misplaced');
    expect(status.adminClientReady).toBe(false);
    expect(status.warnings).toHaveLength(1);
    expect(getSupabaseAdminClient()).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    expect(JSON.stringify(status)).not.toContain(process.env.SUPABASE_SERVICE_ROLE_KEY);

    resetSupabaseAuthClientsForTests();
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_publishable_mistake';
    expect(getSupabaseAdminClient()).toBeNull();
  });

  it('flags service_role keys placed inside SUPABASE_ANON_KEY without leaking key contents', () => {
    const secretJwt = makeFakeJwt({ role: 'service_role' });
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_ANON_KEY = secretJwt;

    const status = getSupabaseAuthConfigStatus();
    expect(status.anonKeyStatus).toBe('service_role_misplaced');
    expect(status.warnings.some((w) => w.includes('Rotate the service_role key'))).toBe(true);
    expect(JSON.stringify(status)).not.toContain(secretJwt);
  });

  it('initializes admin client when a valid service_role or sb_secret_ key is provided', () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = makeFakeJwt({ role: 'service_role' });

    const status = getSupabaseAuthConfigStatus();
    expect(status.serviceRoleKeyStatus).toBe('service_role');
    expect(status.adminClientReady).toBe(true);
    expect(status.warnings).toHaveLength(0);
    expect(getSupabaseAdminClient()).not.toBeNull();
  });

  it('blocks service_role and sb_secret_ keys in browser Supabase config guard', () => {
    expect(isForbiddenBrowserSupabaseKey('')).toBe(false);
    expect(isForbiddenBrowserSupabaseKey('sb_publishable_ok')).toBe(false);
    expect(isForbiddenBrowserSupabaseKey(makeFakeJwt({ role: 'anon' }))).toBe(false);
    expect(isForbiddenBrowserSupabaseKey('sb_secret_blocked')).toBe(true);
    expect(isForbiddenBrowserSupabaseKey(makeFakeJwt({ role: 'service_role' }))).toBe(true);
  });
});
