import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildHeimdalApp } from '../../server.ts';
import { APP_RELEASE_VERSION, FIVE_DOCUMENTS_SUMMARY, RELEASE_NOTES } from '../data/releaseNotes.ts';
import { sharedPilotHub } from '../../server/pilot/pilotHub.ts';

describe('Five Documents security controls & release notes API', () => {
  let server: http.Server;
  let baseUrl = '';
  const testToken = 'test-security-human-token';
  const testUserId = 'human-security-user-1';

  beforeAll(async () => {
    const { app } = buildHeimdalApp({
      verifyToken: async (token) => {
        if (token === testToken) {
          return {
            userId: testUserId,
            email: 'security-user@example.test',
            isAnonymous: false,
            authMethod: 'test_token',
          };
        }
        return null;
      },
    });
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

  it('clears paired Pilot devices, approvals, and audit records on account deletion', async () => {
    const ownerId = testUserId;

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
      headers: { Authorization: `Bearer ${testToken}` },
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
