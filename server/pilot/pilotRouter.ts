import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import {
  createDualRateLimiter,
  extractBearerToken,
  extractWsTicketFromReq,
  getClientIp,
  isGuestRequest,
  type AuthenticatedRequest,
  type TokenVerifier,
  type WsTicketStore,
} from '../ai/authMiddleware.ts';
import { sharedPilotHub } from './pilotHub.ts';
import type { PilotActionRecord, SafetyPolicy } from './riskEngine.ts';
import {
  isValidRemoteFrameDataUrl,
  MAX_REMOTE_INPUT_EVENTS_PER_SEC,
  RemoteInputEventSchema,
  type RemoteControlMode,
  type RemoteQualityPreset,
  type RemoteSessionState,
} from './remoteDesktop.ts';

const ClaimPairingSchema = z.object({
  code: z.string().trim().min(4).max(32),
  name: z.string().trim().max(64).optional(),
  platform: z.enum(['windows', 'android', 'macos', 'linux']).optional(),
  appVersion: z.string().trim().max(32).optional(),
  capabilities: z
    .object({
      apps: z.boolean().optional(),
      browser: z.boolean().optional(),
      vision: z.boolean().optional(),
      wakeWord: z.boolean().optional(),
      voiceId: z.boolean().optional(),
      ollama: z.boolean().optional(),
      remoteScreen: z.boolean().optional(),
      remoteControl: z.boolean().optional(),
      files: z.boolean().optional(),
      shell: z.boolean().optional(),
      uiAutomation: z.boolean().optional(),
    })
    .optional(),
});

const UpdateDeviceSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  safetyPolicy: z.enum(['confirm_risky', 'confirm_all', 'read_only']).optional(),
  voiceSettings: z
    .object({
      wakeWordEnabled: z.boolean().optional(),
      activationMode: z.enum(['always_listen', 'push_to_talk']).optional(),
      voiceIdEnabled: z.boolean().optional(),
      voiceIdEnrolled: z.boolean().optional(),
      sensitivity: z.number().min(0.1).max(1.0).optional(),
      ollamaModel: z.string().trim().min(1).max(80).optional(),
      preferLocalFallback: z.boolean().optional(),
      voicePreset: z.enum(['tactical', 'calm', 'analyst', 'energetic', 'silent']).optional(),
      voiceName: z.string().trim().min(1).max(40).optional(),
      speakingRate: z.number().min(0.85).max(1.25).optional(),
      autoSpeak: z.boolean().optional(),
    })
    .optional(),
  capabilities: z
    .object({
      apps: z.boolean().optional(),
      browser: z.boolean().optional(),
      vision: z.boolean().optional(),
      wakeWord: z.boolean().optional(),
      voiceId: z.boolean().optional(),
      ollama: z.boolean().optional(),
      remoteScreen: z.boolean().optional(),
      remoteControl: z.boolean().optional(),
      files: z.boolean().optional(),
      shell: z.boolean().optional(),
      uiAutomation: z.boolean().optional(),
    })
    .optional(),
});

const SubmitActionSchema = z.object({
  actionId: z.string().trim().max(120).optional(),
  sessionId: z.string().trim().max(120).optional(),
  deviceId: z.string().trim().max(80).optional(),
  source: z.enum(['voice', 'web', 'android', 'windows', 'agent']).default('web'),
  domain: z.enum(['desktop', 'platform']),
  toolName: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(320),
  args: z.record(z.string(), z.unknown()).default({}),
  before: z.record(z.string(), z.unknown()).optional(),
  after: z.record(z.string(), z.unknown()).optional(),
  diffPreview: z
    .array(
      z.object({
        field: z.string().max(80),
        before: z.string().max(240),
        after: z.string().max(240),
      })
    )
    .max(24)
    .optional(),
  screenshotThumbRef: z.string().max(500).optional(),
  reversible: z.boolean().optional(),
});

const ResolveApprovalSchema = z.object({
  decision: z.enum(['approve_once', 'approve_session', 'deny']),
});

const AckActionSchema = z.object({
  status: z.enum(['executed', 'failed', 'undone']),
  resultMessage: z.string().max(2400).optional(),
  errorMessage: z.string().max(800).optional(),
});

// Strict OpenUltron-style routing key sync payload: only NVIDIA NIM & OmniRoute credentials are permitted.
// Personal integration secrets (Mail, Calendar, Stripe, Supabase, etc.) are rejected by .strict().
export const RoutingKeySyncSchema = z
  .object({
    nvidiaApiKeys: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
    omniRouteUrl: z.string().trim().max(500).optional(),
    omniRouteApiKey: z.string().trim().max(500).optional(),
    omniRouteModel: z.string().trim().max(160).optional(),
    preferredModel: z.string().trim().max(160).optional(),
    updatedAt: z.string().trim().max(64).optional(),
  })
  .strict();

export function createPilotPublicRouter() {
  const router = express.Router();
  const claimLimiter = createDualRateLimiter(12, 24, 60_000);

  router.post('/pair/claim', (req, res) => {
    const rate = claimLimiter(undefined, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ ok: false, error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }

    const parsed = ClaimPairingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid pairing request payload.' });
      return;
    }

    const outcome = sharedPilotHub.claimPairingCode(parsed.data);
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.status(201).json({
      ok: true,
      device: outcome.device,
      deviceToken: outcome.deviceToken,
    });
  });

  return router;
}

export function createPilotProtectedRouter() {
  const router = express.Router();
  const actionLimiter = createDualRateLimiter(60, 120, 60_000);

  router.get('/sync', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    res.json({ ok: true, ...sharedPilotHub.getSyncSnapshot(userId) });
  });

  router.get('/devices', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    res.json({ ok: true, devices: sharedPilotHub.listDevices(userId) });
  });

  router.post('/pair/create', async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    try {
      const pairing = await sharedPilotHub.createPairingSession(userId);
      res.status(201).json({ ok: true, pairing });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to generate pairing QR code.',
      });
    }
  });

  router.patch('/devices/:deviceId', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const deviceId = String(req.params.deviceId || '').trim();
    const parsed = UpdateDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid device update payload.' });
      return;
    }
    const updated = sharedPilotHub.updateDevice(userId, deviceId, {
      name: parsed.data.name,
      safetyPolicy: parsed.data.safetyPolicy as SafetyPolicy | undefined,
      voiceSettings: parsed.data.voiceSettings,
      capabilities: parsed.data.capabilities,
    });
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Paired device not found.' });
      return;
    }
    res.json({ ok: true, device: updated });
  });

  router.delete('/devices/:deviceId', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const deviceId = String(req.params.deviceId || '').trim();
    const revoked = sharedPilotHub.revokeDevice(userId, deviceId);
    if (!revoked) {
      res.status(404).json({ ok: false, error: 'Paired device not found.' });
      return;
    }
    res.json({ ok: true, deviceId });
  });

  const handleSubmitAction = (
    req: AuthenticatedRequest,
    res: express.Response,
    forcedDomain?: 'desktop' | 'platform'
  ) => {
    const userId = req.authUser!.userId;
    const rate = actionLimiter(userId, getClientIp(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ ok: false, error: `Rate limit exceeded. Wait ${rate.retryAfterSec}s.` });
      return;
    }

    const rawBody = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    if (forcedDomain) rawBody.domain = forcedDomain;
    const parsed = SubmitActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid action payload.' });
      return;
    }

    const result = sharedPilotHub.submitAction({
      ...parsed.data,
      ownerUserId: userId,
    });
    const statusCode =
      result.record.riskLevel === 'blocked'
        ? 403
        : result.record.status === 'pending_approval'
        ? 202
        : 200;
    res.status(statusCode).json({
      ok: result.record.riskLevel !== 'blocked',
      duplicate: result.duplicate,
      action: result.record,
    });
  };

  router.post('/commands', (req: AuthenticatedRequest, res) => handleSubmitAction(req, res));
  router.post('/platform-actions', (req: AuthenticatedRequest, res) =>
    handleSubmitAction(req, res, 'platform')
  );

  router.post('/platform-actions/:actionId/ack', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const actionId = String(req.params.actionId || '').trim();
    const parsed = AckActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid acknowledgement payload.' });
      return;
    }
    const updated = sharedPilotHub.markActionStatus(
      userId,
      actionId,
      parsed.data.status,
      parsed.data.errorMessage,
      parsed.data.resultMessage
    );
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Action record not found.' });
      return;
    }
    res.json({ ok: true, action: updated });
  });

  router.post('/approvals/:actionId/resolve', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const actionId = String(req.params.actionId || '').trim();
    const parsed = ResolveApprovalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid approval decision.' });
      return;
    }
    const outcome = sharedPilotHub.resolveApproval(
      userId,
      actionId,
      parsed.data.decision,
      req.authUser!.email || userId
    );
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.json({
      ok: true,
      alreadyResolved: outcome.alreadyResolved,
      action: outcome.record,
    });
  });

  router.post('/sessions/stop', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const sessionId =
      req.body && typeof req.body.sessionId === 'string' ? req.body.sessionId.trim() : undefined;
    const result = sharedPilotHub.stopAllSessions(userId, sessionId || undefined);
    res.json({ ok: true, ...result });
  });

  router.get('/audit', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    res.json({ ok: true, auditLog: sharedPilotHub.getAuditLog(userId) });
  });

  router.get('/remote/sessions', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    res.json({ ok: true, sessions: sharedPilotHub.getRemoteSessions(userId) });
  });

  router.post('/remote/sessions/stop', (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const sessionId =
      req.body && typeof req.body.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (sessionId) {
      const stopped = sharedPilotHub.stopRemoteSession(userId, sessionId, 'user_stopped');
      res.json({ ok: true, stopped: stopped ? 1 : 0, session: stopped });
      return;
    }
    const stopped = sharedPilotHub.stopAllRemoteSessions(userId, 'user_stopped_all');
    res.json({ ok: true, stopped });
  });

  return router;
}

interface PilotSocketMeta {
  ws: WebSocket;
  userId: string;
  deviceId?: string;
}

export function attachPilotWebSocketServer(
  httpServer: http.Server,
  deps: {
    wsTicketStore: WsTicketStore;
    verifyToken: TokenVerifier;
    isOriginAllowed: (origin: string | undefined, req: http.IncomingMessage) => boolean;
  }
) {
  const { wsTicketStore, verifyToken, isOriginAllowed } = deps;
  const wsLimiter = createDualRateLimiter(24, 48, 60_000);
  const clientsByUser = new Map<string, Set<PilotSocketMeta>>();

  const unsubscribeHub = sharedPilotHub.subscribe((ownerUserId, evt) => {
    const room = clientsByUser.get(ownerUserId);
    if (!room) return;
    const frame = JSON.stringify({ event: evt.event, data: evt.payload });
    for (const meta of room) {
      if (evt.event === 'device:revoked' && evt.targetDeviceId && meta.deviceId === evt.targetDeviceId) {
        try {
          meta.ws.close(4001, 'Device revoked');
        } catch {
          // Ignore close error
        }
        continue;
      }
      if (evt.targetDeviceId && meta.deviceId && meta.deviceId !== evt.targetDeviceId) {
        continue;
      }
      if (meta.ws.readyState === WebSocket.OPEN) {
        meta.ws.send(frame);
      }
    }
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/api/pilot/ws',
    maxPayload: 1024 * 1024,
    verifyClient: async (info, done) => {
      if (!isOriginAllowed(info.origin, info.req)) {
        done(false, 403, 'Origin not allowed');
        return;
      }
      if (isGuestRequest(info.req)) {
        done(false, 403, 'Guest mode cannot open Pilot bridge');
        return;
      }
      const ticket = extractWsTicketFromReq(info.req);
      let user = ticket ? wsTicketStore.consume(ticket) : null;
      if (!user) {
        const bearer = extractBearerToken(info.req.headers.authorization);
        if (bearer) {
          const deviceAuth = sharedPilotHub.verifyDeviceToken(bearer);
          if (deviceAuth) {
            user = deviceAuth;
          } else {
            user = await verifyToken(bearer);
          }
        }
      }
      if (!user || user.isAnonymous) {
        done(false, 401, 'Unauthorized');
        return;
      }
      const rate = wsLimiter(user.userId, getClientIp(info.req));
      if (!rate.allowed) {
        done(false, 429, 'Too many Pilot WebSocket connections');
        return;
      }
      (info.req as http.IncomingMessage & { __pilotUser?: typeof user }).__pilotUser = user;
      done(true);
    },
  });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const authUser = (
      req as http.IncomingMessage & {
        __pilotUser?: { userId: string; deviceId?: string };
      }
    ).__pilotUser;
    if (!authUser) {
      ws.close(1008, 'Unauthorized');
      return;
    }

    const meta: PilotSocketMeta = {
      ws,
      userId: authUser.userId,
      deviceId: authUser.deviceId,
    };

    const room = clientsByUser.get(meta.userId) ?? new Set<PilotSocketMeta>();
    room.add(meta);
    clientsByUser.set(meta.userId, room);

    if (meta.deviceId) {
      sharedPilotHub.setDevicePresence(meta.deviceId, true);
    }

    const sendFrame = (event: string, data: unknown) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ event, data }));
      }
    };

    sendFrame('sync:snapshot', sharedPilotHub.getSyncSnapshot(meta.userId));

    ws.on('message', (raw) => {
      let msg: { event?: string; data?: Record<string, unknown> };
      try {
        msg = JSON.parse(raw.toString()) as { event?: string; data?: Record<string, unknown> };
      } catch {
        return;
      }

      if (msg.event === 'ping') {
        sendFrame('pong', { ts: Date.now() });
        return;
      }

      if (msg.event === 'sync:request') {
        sendFrame('sync:snapshot', sharedPilotHub.getSyncSnapshot(meta.userId));
        return;
      }

      if (msg.event === 'voice:state' || msg.event === 'voice:transcript' || msg.event === 'voice:enroll_status') {
        const targetRoom = clientsByUser.get(meta.userId);
        if (!targetRoom) return;
        const relay = JSON.stringify({ event: msg.event, data: { ...(msg.data ?? {}), deviceId: meta.deviceId } });
        for (const peer of targetRoom) {
          if (peer.ws !== ws && peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.send(relay);
          }
        }
        return;
      }

      if (msg.event === 'pilot:step' && msg.data && typeof msg.data.actionId === 'string') {
        const statusRaw = msg.data.status;
        if (statusRaw === 'executed' || statusRaw === 'failed') {
          const thumbCandidate =
            typeof msg.data.screenshotThumbRef === 'string' &&
            isValidRemoteFrameDataUrl(msg.data.screenshotThumbRef)
              ? msg.data.screenshotThumbRef
              : undefined;
          sharedPilotHub.markActionStatus(
            meta.userId,
            msg.data.actionId,
            statusRaw,
            typeof msg.data.errorMessage === 'string' ? msg.data.errorMessage : undefined,
            typeof msg.data.resultMessage === 'string' ? msg.data.resultMessage : undefined,
            thumbCandidate
          );
        }
        return;
      }

      if (msg.event === 'pilot:action_submit' && msg.data) {
        const parsed = SubmitActionSchema.safeParse(msg.data);
        if (parsed.success) {
          const outcome = sharedPilotHub.submitAction({
            ...parsed.data,
            ownerUserId: meta.userId,
            deviceId: parsed.data.deviceId ?? meta.deviceId,
          });
          sendFrame('pilot:action_ack', {
            actionId: outcome.record.actionId,
            duplicate: outcome.duplicate,
            record: outcome.record as PilotActionRecord,
          });
        }
        return;
      }

      if (msg.event === 'pilot:stop') {
        sharedPilotHub.stopAllSessions(
          meta.userId,
          typeof msg.data?.sessionId === 'string' ? msg.data.sessionId : undefined
        );
        return;
      }

      if (msg.event === 'remote:session_start' && msg.data) {
        const hostDeviceId =
          typeof msg.data.hostDeviceId === 'string' ? msg.data.hostDeviceId.trim() : '';
        if (!hostDeviceId) return;
        const quality =
          msg.data.quality === 'eco' || msg.data.quality === 'sharp'
            ? msg.data.quality
            : 'balanced';
        const mode: RemoteControlMode =
          msg.data.mode === 'view_only' ? 'view_only' : 'control';
        const outcome = sharedPilotHub.startRemoteSession({
          ownerUserId: meta.userId,
          hostDeviceId,
          viewerDeviceId: meta.deviceId,
          viewerLabel:
            typeof msg.data.viewerLabel === 'string' ? msg.data.viewerLabel : undefined,
          viewerPlatform:
            msg.data.viewerPlatform === 'android' ||
            msg.data.viewerPlatform === 'windows' ||
            msg.data.viewerPlatform === 'macos' ||
            msg.data.viewerPlatform === 'linux'
              ? msg.data.viewerPlatform
              : 'web',
          quality,
          mode,
        });
        if (!outcome.ok) {
          sendFrame('remote:error', { error: outcome.error });
        }
        return;
      }

      if (
        (msg.event === 'remote:session_state' || msg.event === 'remote:session_accept') &&
        msg.data &&
        typeof msg.data.sessionId === 'string'
      ) {
        const sessionId = msg.data.sessionId.trim();
        const allowedStates = new Set<RemoteSessionState>([
          'requesting',
          'awaiting_permission',
          'active',
          'stopped',
          'error',
        ]);
        const rawState =
          msg.event === 'remote:session_accept'
            ? 'active'
            : typeof msg.data.state === 'string' && allowedStates.has(msg.data.state as RemoteSessionState)
            ? (msg.data.state as RemoteSessionState)
            : undefined;
        sharedPilotHub.updateRemoteSession(meta.userId, sessionId, {
          state: rawState,
          canControl:
            typeof msg.data.canControl === 'boolean' ? msg.data.canControl : undefined,
          width: typeof msg.data.width === 'number' ? msg.data.width : undefined,
          height: typeof msg.data.height === 'number' ? msg.data.height : undefined,
          errorMessage:
            typeof msg.data.errorMessage === 'string' ? msg.data.errorMessage : undefined,
        });
        return;
      }

      if (msg.event === 'remote:quality_update' && msg.data && typeof msg.data.sessionId === 'string') {
        const quality = msg.data.quality as RemoteQualityPreset;
        if (quality === 'eco' || quality === 'balanced' || quality === 'sharp') {
          sharedPilotHub.updateRemoteSession(meta.userId, msg.data.sessionId.trim(), { quality });
        }
        return;
      }

      if (msg.event === 'remote:mode_update' && msg.data && typeof msg.data.sessionId === 'string') {
        const mode = msg.data.mode as RemoteControlMode;
        if (mode === 'control' || mode === 'view_only') {
          sharedPilotHub.updateRemoteSession(meta.userId, msg.data.sessionId.trim(), { mode });
        }
        return;
      }

      if (msg.event === 'remote:session_stop' && msg.data) {
        const sessionId = typeof msg.data.sessionId === 'string' ? msg.data.sessionId.trim() : '';
        const reason =
          typeof msg.data.reason === 'string' ? msg.data.reason.trim().slice(0, 60) : 'user_stopped';
        if (sessionId) {
          sharedPilotHub.stopRemoteSession(meta.userId, sessionId, reason);
        } else {
          sharedPilotHub.stopAllRemoteSessions(meta.userId, reason);
        }
        return;
      }

      if (msg.event === 'remote:frame' && msg.data && typeof msg.data.sessionId === 'string') {
        const sessionId = msg.data.sessionId.trim();
        const session = sharedPilotHub.getRemoteSession(meta.userId, sessionId);
        if (!session) return;
        const dataUrl = typeof msg.data.dataUrl === 'string' ? msg.data.dataUrl : '';
        if (!isValidRemoteFrameDataUrl(dataUrl)) return;

        // Only accept frames from the designated host socket
        if (
          !session.hostDeviceId.startsWith('web:') &&
          meta.deviceId &&
          meta.deviceId !== session.hostDeviceId
        ) {
          return;
        }

        sharedPilotHub.updateRemoteSession(
          meta.userId,
          sessionId,
          {
            touchLastFrame: true,
            width: typeof msg.data.width === 'number' ? msg.data.width : undefined,
            height: typeof msg.data.height === 'number' ? msg.data.height : undefined,
            fps: typeof msg.data.fps === 'number' ? msg.data.fps : undefined,
          },
          session.state !== 'active'
        );

        const targetRoom = clientsByUser.get(meta.userId);
        if (!targetRoom) return;
        const framePacket = JSON.stringify({
          event: 'remote:frame',
          data: {
            sessionId,
            dataUrl,
            width: typeof msg.data.width === 'number' ? Math.round(msg.data.width) : undefined,
            height: typeof msg.data.height === 'number' ? Math.round(msg.data.height) : undefined,
            ts: Date.now(),
          },
        });
        for (const peer of targetRoom) {
          if (peer.ws === ws || peer.ws.readyState !== WebSocket.OPEN) continue;
          // Drop stale frames if a viewer connection is backed up
          if (peer.ws.bufferedAmount > 512 * 1024) continue;
          peer.ws.send(framePacket);
        }
        return;
      }

      if (msg.event === 'remote:input' && msg.data && typeof msg.data.sessionId === 'string') {
        const sessionId = msg.data.sessionId.trim();
        const session = sharedPilotHub.getRemoteSession(meta.userId, sessionId);
        if (!session || session.mode !== 'control' || !session.canControl) return;

        // Per-socket input event rate limiter (60 events/sec)
        const now = Date.now();
        if (now - inputWindowStart >= 1000) {
          inputWindowStart = now;
          inputCount = 0;
        }
        inputCount += 1;
        if (inputCount > MAX_REMOTE_INPUT_EVENTS_PER_SEC) return;

        const parsedInput = RemoteInputEventSchema.safeParse(msg.data.input);
        if (!parsedInput.success) return;

        const targetRoom = clientsByUser.get(meta.userId);
        if (!targetRoom) return;
        const packet = JSON.stringify({
          event: 'remote:input',
          data: { sessionId, input: parsedInput.data },
        });
        for (const peer of targetRoom) {
          if (peer.ws === ws || peer.ws.readyState !== WebSocket.OPEN) continue;
          if (!session.hostDeviceId.startsWith('web:') && peer.deviceId !== session.hostDeviceId) {
            continue;
          }
          peer.ws.send(packet);
        }
        return;
      }

      if (msg.event === 'pilot:keys_sync' && msg.data) {
        const now = Date.now();
        if (now - keySyncWindowStart >= 60_000) {
          keySyncWindowStart = now;
          keySyncCount = 0;
        }
        keySyncCount += 1;
        if (keySyncCount > 12) {
          sendFrame('pilot:keys_sync_ack', { ok: false, error: 'Key sync rate limit exceeded. Wait a minute.' });
          return;
        }
        const parsed = RoutingKeySyncSchema.safeParse(msg.data);
        if (!parsed.success) {
          sendFrame('pilot:keys_sync_ack', { ok: false, error: 'Invalid routing key sync payload (only NVIDIA & OmniRoute keys allowed).' });
          return;
        }
        const bundle = {
          ...parsed.data,
          updatedAt: parsed.data.updatedAt || new Date().toISOString(),
        };
        const targetRoom = clientsByUser.get(meta.userId);
        let deliveredCount = 0;
        if (targetRoom) {
          const packet = JSON.stringify({
            event: 'pilot:keys_sync',
            data: bundle,
          });
          for (const peer of targetRoom) {
            if (peer.ws === ws || peer.ws.readyState !== WebSocket.OPEN) continue;
            peer.ws.send(packet);
            deliveredCount += 1;
          }
        }
        sendFrame('pilot:keys_sync_ack', { ok: true, deliveredCount });
        return;
      }

      if (msg.event === 'pilot:keys_request') {
        const targetRoom = clientsByUser.get(meta.userId);
        if (!targetRoom) return;
        const packet = JSON.stringify({
          event: 'pilot:keys_request',
          data: { requesterDeviceId: meta.deviceId ?? 'web', ts: Date.now() },
        });
        for (const peer of targetRoom) {
          if (peer.ws === ws || peer.ws.readyState !== WebSocket.OPEN) continue;
          peer.ws.send(packet);
        }
        return;
      }
    });

    let inputWindowStart = Date.now();
    let inputCount = 0;
    let keySyncWindowStart = Date.now();
    let keySyncCount = 0;

    const cleanup = () => {
      const currentRoom = clientsByUser.get(meta.userId);
      if (currentRoom) {
        currentRoom.delete(meta);
        if (currentRoom.size === 0) {
          clientsByUser.delete(meta.userId);
        }
      }
      if (meta.deviceId) {
        sharedPilotHub.stopRemoteSessionsForDevice(meta.userId, meta.deviceId, 'host_disconnected');
        sharedPilotHub.setDevicePresence(meta.deviceId, false);
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  wss.on('close', () => {
    unsubscribeHub();
  });

  return wss;
}
