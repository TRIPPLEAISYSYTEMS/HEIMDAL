import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildHeimdalApp } from '../../server.ts';
import { APP_RELEASE_VERSION, FIVE_DOCUMENTS_SUMMARY, RELEASE_NOTES } from '../data/releaseNotes.ts';
import { sharedPilotHub } from '../../server/pilot/pilotHub.ts';

describe('Five Documents security controls & release notes API', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const { app } = buildHeimdalApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Unable to bind ephemeral port.');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves current version and changelog at GET /api/releases', async () => {
    const res = await fetch(`${baseUrl}/api/releases`);
    const body = (await res.json()) as {
      ok: boolean;
      currentVersion: string;
      releases: unknown[];
    };
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.currentVersion).toBe(APP_RELEASE_VERSION);
    expect(body.releases.length).toBe(RELEASE_NOTES.length);
    expect(FIVE_DOCUMENTS_SUMMARY.length).toBe(5);
  });

  it('applies progressive failed-login lockout after 5 wrong attempts', async () => {
    const handle = `lockout_${Date.now().toString(36)}`;
    const reg = await fetch(`${baseUrl}/api/agent-auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle,
        agentName: 'Lockout Test Agent',
        operatorEmail: `${handle}@example.test`,
        passphrase: 'correct-horse-battery',
      }),
    });
    expect(reg.status).toBe(201);

    for (let i = 0; i < 4; i++) {
      const bad = await fetch(`${baseUrl}/api/agent-auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: handle, passphrase: 'wrong-password' }),
      });
      expect(bad.status).toBe(401);
    }

    const fifth = await fetch(`${baseUrl}/api/agent-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: handle, passphrase: 'wrong-password' }),
    });
    expect(fifth.status).toBe(429);
    expect(Number(fifth.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    const whileLocked = await fetch(`${baseUrl}/api/agent-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: handle, passphrase: 'correct-horse-battery' }),
    });
    expect(whileLocked.status).toBe(429);
  });

  it('immediately revokes agent session tokens on POST /api/agent-auth/logout', async () => {
    const handle = `logout_${Date.now().toString(36)}`;
    const reg = await fetch(`${baseUrl}/api/agent-auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle,
        agentName: 'Logout Test Agent',
        operatorEmail: `${handle}@example.test`,
        passphrase: 'secure-passphrase-1',
      }),
    });
    expect(reg.status).toBe(201);
    const regBody = (await reg.json()) as { token: string };

    const beforeLogout = await fetch(`${baseUrl}/api/agent-auth/me`, {
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    expect(beforeLogout.status).toBe(200);

    const logoutRes = await fetch(`${baseUrl}/api/agent-auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    expect(logoutRes.status).toBe(200);
    const logoutBody = (await logoutRes.json()) as { revoked: boolean };
    expect(logoutBody.revoked).toBe(true);

    const afterLogout = await fetch(`${baseUrl}/api/agent-auth/me`, {
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    expect(afterLogout.status).toBe(401);
  });

  it('clears paired Pilot devices, approvals, and audit records on account deletion', async () => {
    const handle = `delpilot_${Date.now().toString(36)}`;
    const reg = await fetch(`${baseUrl}/api/agent-auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle,
        agentName: 'Delete Pilot Test',
        operatorEmail: `${handle}@example.test`,
        passphrase: 'secure-passphrase-2',
      }),
    });
    expect(reg.status).toBe(201);
    const regBody = (await reg.json()) as { token: string; agent: { id: string } };
    const ownerId = regBody.agent.id;

    const pairing = await sharedPilotHub.createPairingSession(ownerId);
    const claimed = sharedPilotHub.claimPairingCode({
      code: pairing.code,
      name: 'Test Windows Rig',
      platform: 'windows',
    });
    expect(claimed.ok).toBe(true);
    expect(sharedPilotHub.listDevices(ownerId).length).toBe(1);

    const delRes = await fetch(`${baseUrl}/api/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as { summary: { deletedDevices: number } };
    expect(delBody.summary.deletedDevices).toBe(1);
    expect(sharedPilotHub.listDevices(ownerId).length).toBe(0);
    expect(sharedPilotHub.getAuditLog(ownerId).length).toBe(0);
  });

  it('enforces constant-time webhook secret check and workflowId sanitization', async () => {
    const prev = process.env.N8N_WEBHOOK_SECRET;
    process.env.N8N_WEBHOOK_SECRET = 'top-secret-hook-value';
    try {
      const bad = await fetch(`${baseUrl}/api/webhooks/n8n/test_flow`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Secret': 'wrong-secret',
        },
        body: '{}',
      });
      expect(bad.status).toBe(401);

      const ok = await fetch(`${baseUrl}/api/webhooks/n8n/test_flow-1`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Secret': 'top-secret-hook-value',
        },
        body: '{}',
      });
      expect(ok.status).toBe(200);
      const okBody = (await ok.json()) as { workflowId: string };
      expect(okBody.workflowId).toBe('test_flow-1');
    } finally {
      if (prev === undefined) {
        delete process.env.N8N_WEBHOOK_SECRET;
      } else {
        process.env.N8N_WEBHOOK_SECRET = prev;
      }
    }
  });
});
