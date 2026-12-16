import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildHeimdalApp } from '../../server';
import {
  DEFAULT_CONSENT_PREFERENCES,
  OPTIONAL_DIAGNOSTICS_KEY,
  acceptEssentialOnlyConsent,
  clearStoredConsentPreferences,
  getConsentPreferences,
  hasConsentFor,
  saveConsentPreferences,
  setConsentedOptionalItem,
} from '../lib/consentManager';
import { purgeAllHeimdalBrowserData } from '../lib/offlineCache';

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function installMockWindowStorage() {
  const localStorage = createMockStorage();
  const sessionStorage = createMockStorage();

  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevLocal = (globalThis as { localStorage?: unknown }).localStorage;
  if (!prevWindow) {
    (globalThis as { window: unknown }).window = {
      localStorage,
      sessionStorage,
    };
  }
  if (!prevLocal) {
    (globalThis as { localStorage: unknown }).localStorage = localStorage;
  }

  return () => {
    if (!prevWindow) {
      delete (globalThis as { window?: unknown }).window;
    }
    if (!prevLocal) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  };
}

describe('Consent Manager & Browser Storage Gating', () => {
  it('defaults non-essential consent categories to false and blocks optional storage until granted', () => {
    const restoreWindow = installMockWindowStorage();
    try {
      clearStoredConsentPreferences();
      const prefs = getConsentPreferences();
      expect(prefs.essential).toBe(true);
      expect(prefs.preferences).toBe(false);
      expect(prefs.diagnostics).toBe(false);
      expect(prefs.marketing).toBe(false);
      expect(DEFAULT_CONSENT_PREFERENCES.marketing).toBe(false);

      expect(hasConsentFor('essential')).toBe(true);
      expect(hasConsentFor('diagnostics')).toBe(false);
      expect(setConsentedOptionalItem('diagnostics', OPTIONAL_DIAGNOSTICS_KEY, 'trace-1')).toBe(false);

      saveConsentPreferences({ preferences: false, diagnostics: true, marketing: false });
      expect(hasConsentFor('diagnostics')).toBe(true);
      expect(setConsentedOptionalItem('diagnostics', OPTIONAL_DIAGNOSTICS_KEY, 'trace-1')).toBe(true);

      // Withdrawing consent removes previously stored optional diagnostics key
      acceptEssentialOnlyConsent();
      expect(hasConsentFor('diagnostics')).toBe(false);
      expect(window.localStorage.getItem(OPTIONAL_DIAGNOSTICS_KEY)).toBeNull();
    } finally {
      restoreWindow();
    }
  });

  it('purges Heimdal local and session keys cleanly during account deletion', async () => {
    const restoreWindow = installMockWindowStorage();
    try {
      window.localStorage.setItem('heimdal_v2_state_v1:user-1', '{"ok":true}');
      window.localStorage.setItem('heimdal_workspace_v1:user-1', '{"ok":true}');
      window.localStorage.setItem('heimdal_agent_auth_session_v1', 'tok');
      window.localStorage.setItem('unrelated_app_key', 'keep');

      await purgeAllHeimdalBrowserData('user-1');

      expect(window.localStorage.getItem('heimdal_v2_state_v1:user-1')).toBeNull();
      expect(window.localStorage.getItem('heimdal_workspace_v1:user-1')).toBeNull();
      expect(window.localStorage.getItem('heimdal_agent_auth_session_v1')).toBeNull();
      expect(window.localStorage.getItem('unrelated_app_key')).toBe('keep');
    } finally {
      restoreWindow();
    }
  });
});

describe('Privacy, Unsubscribe, Subscription Cancellation & Account Deletion API', () => {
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

  it('enforces auth on deletion/communications and supports unsubscribe, pass cancellation, and full account erasure', async () => {
    const suffix = Date.now().toString(36);

    // Unauthenticated DELETE /api/account must return 401
    const unauthDel = await fetch(`${baseUrl}/api/account`, { method: 'DELETE' });
    expect(unauthDel.status).toBe(401);

    // Unauthenticated GET /api/privacy/communications must return 401
    const unauthComms = await fetch(`${baseUrl}/api/privacy/communications`);
    expect(unauthComms.status).toBe(401);

    // Public email unsubscribe validation & success
    const invalidUnsub = await fetch(`${baseUrl}/api/privacy/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    expect(invalidUnsub.status).toBe(400);

    const validUnsub = await fetch(`${baseUrl}/api/privacy/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `privacy-${suffix}@example.com` }),
    });
    expect(validUnsub.status).toBe(200);
    const unsubJson = (await validUnsub.json()) as { ok: boolean; unsubscribedAt: string };
    expect(unsubJson.ok).toBe(true);
    expect(Boolean(unsubJson.unsubscribedAt)).toBe(true);

    // Register AI Agent account with explicit ageConfirmed + opt-in off by default
    const regRes = await fetch(`${baseUrl}/api/agent-auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle: `privacy-agent-${suffix}`,
        agentName: 'Privacy Compliance Test Agent',
        operatorEmail: `agent-priv-${suffix}@example.com`,
        passphrase: 'strong-privacy-pass-123',
        plan: 'agent_pro_29',
        ageConfirmed: true,
        marketingOptIn: false,
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      ok: boolean;
      token: string;
      agent: { id: string; subscription: { status: string } };
    };
    expect(regJson.agent.subscription.status).toBe('active');

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regJson.token}`,
    };

    // Communication preferences default to opt-out (false/false)
    const getComms = await fetch(`${baseUrl}/api/privacy/communications`, { headers });
    expect(getComms.status).toBe(200);
    const getCommsJson = (await getComms.json()) as {
      preferences: { marketingEmails: boolean; productUpdates: boolean };
    };
    expect(getCommsJson.preferences.marketingEmails).toBe(false);
    expect(getCommsJson.preferences.productUpdates).toBe(false);

    // Toggle opt-in on, then off
    const patchComms = await fetch(`${baseUrl}/api/privacy/communications`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ productUpdates: true, marketingEmails: false }),
    });
    expect(patchComms.status).toBe(200);
    const patchJson = (await patchComms.json()) as {
      preferences: { marketingEmails: boolean; productUpdates: boolean };
    };
    expect(patchJson.preferences.productUpdates).toBe(true);
    expect(patchJson.preferences.marketingEmails).toBe(false);

    // Self-serve $29/mo Autonomous Agent Pass cancellation
    const cancelRes = await fetch(`${baseUrl}/api/agent-auth/subscription/cancel`, {
      method: 'POST',
      headers,
    });
    expect(cancelRes.status).toBe(200);
    const cancelJson = (await cancelRes.json()) as {
      ok: boolean;
      agent: { subscription: { status: string; cancelledAt?: string } };
    };
    expect(cancelJson.ok).toBe(true);
    expect(cancelJson.agent.subscription.status).toBe('cancelled');
    expect(Boolean(cancelJson.agent.subscription.cancelledAt)).toBe(true);

    // Create a custom module then delete the entire account & verify erasure
    const modRes = await fetch(`${baseUrl}/api/agent-os/modules`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Temp Erasure Test Module',
        slug: `erasure-mod-${suffix}`,
        description: 'Deleted with account',
        layout: 'table',
        fields: [{ id: 'f1', key: 'title', label: 'Title', type: 'text', required: true }],
        records: [],
      }),
    });
    expect(modRes.status).toBe(201);

    const delRes = await fetch(`${baseUrl}/api/account`, {
      method: 'DELETE',
      headers,
    });
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as {
      ok: boolean;
      summary: { deletedAgent: boolean; deletedModules: number };
    };
    expect(delJson.ok).toBe(true);
    expect(delJson.summary.deletedAgent).toBe(true);
    expect(delJson.summary.deletedModules).toBeGreaterThanOrEqual(1);

    // Token is now invalidated because the agent record no longer exists
    const meAfter = await fetch(`${baseUrl}/api/agent-auth/me`, { headers });
    expect(meAfter.status).toBe(401);
  });
});
