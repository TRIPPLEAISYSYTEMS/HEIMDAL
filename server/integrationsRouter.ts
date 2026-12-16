import express from 'express';
import { AGENT_PROVIDERS, type AgentProviderId } from '../src/lib/agentProviders.ts';
import { getProvidersWithStatus, testProviderConnection } from './agentService.ts';
import { validateExternalHttpUrl } from './orchestrator.ts';

import type { AuthenticatedRequest } from './ai/authMiddleware.ts';

const VALID_AI_PROVIDER_IDS = new Set<AgentProviderId>(AGENT_PROVIDERS.map((p) => p.id));

export function createIntegrationsRouter() {
  const router = express.Router();

  router.get('/status', (req: AuthenticatedRequest, res) => {
    const aiProviders = getProvidersWithStatus(req.authUser?.userId);
    const integrations = [
      {
        id: 'google-calendar',
        name: 'Google Calendar',
        category: 'Google Workspace',
        status: process.env.VITE_GOOGLE_CLIENT_ID ? 'oauth_client_ready' : 'awaiting_credentials',
        envVars: ['VITE_GOOGLE_CLIENT_ID (or in-app Workspace OAuth Connect)'],
        description: 'Client-side OAuth sync for Calendar events and Google Tasks.',
      },
      {
        id: 'gmail',
        name: 'Gmail Outreach Drafts',
        category: 'Google Workspace',
        status: process.env.VITE_GOOGLE_CLIENT_ID ? 'oauth_client_ready' : 'awaiting_credentials',
        envVars: ['Google Workspace OAuth Scope (gmail.compose / gmail.readonly)'],
        description: 'Confirmed CRM email outreach drafts and communication log.',
      },
      {
        id: 'github',
        name: 'GitHub Repositories',
        category: 'Developer Ecosystem',
        status: process.env.GITHUB_TOKEN ? 'configured' : 'awaiting_credentials',
        envVars: ['GITHUB_TOKEN'],
        description: 'Repository releases and issue awareness for ventures.',
      },
      {
        id: 'n8n',
        name: 'n8n Workflow Automation',
        category: 'Automation',
        status: process.env.N8N_WEBHOOK_BASE_URL ? 'configured' : 'awaiting_credentials',
        envVars: ['N8N_WEBHOOK_BASE_URL', 'N8N_WEBHOOK_SECRET'],
        description: 'Bi-directional workflow webhooks (inbound & outbound).',
      },
      {
        id: 'telegram',
        name: 'Telegram Bot Capture',
        category: 'Messaging Capture',
        status: process.env.TELEGRAM_BOT_TOKEN ? 'configured' : 'awaiting_credentials',
        envVars: ['TELEGRAM_BOT_TOKEN'],
        description: 'Forward messages and voice memos into Universal Capture Inbox.',
      },
      {
        id: 'whatsapp',
        name: 'WhatsApp Business Cloud',
        category: 'Messaging Capture',
        status: process.env.WHATSAPP_BUSINESS_TOKEN ? 'configured' : 'awaiting_credentials',
        envVars: ['WHATSAPP_BUSINESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
        description: 'Client message notifications and verified intake routing.',
      },
      ...aiProviders.map((p) => ({
        id: `ai-${p.id}`,
        name: `AI · ${p.name}`,
        category: 'AI Provider',
        status: p.configured ? 'configured' : 'awaiting_credentials',
        envVars: p.secondaryEnvVar ? [p.envVar, p.secondaryEnvVar] : [p.envVar],
        description: p.description,
      })),
    ];

    res.json({ integrations });
  });

  router.post('/n8n/trigger', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const pathSuffix = typeof body.webhookPath === 'string' ? body.webhookPath.trim() : '';
    const customUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';

    if (
      pathSuffix &&
      (pathSuffix.includes('://') ||
        pathSuffix.includes('..') ||
        pathSuffix.includes('@') ||
        /[\r\n]/.test(pathSuffix))
    ) {
      res.status(400).json({ ok: false, error: 'Invalid webhookPath format.' });
      return;
    }

    const baseUrl = process.env.N8N_WEBHOOK_BASE_URL?.trim() || '';
    const targetUrl =
      customUrl ||
      (baseUrl && pathSuffix
        ? `${baseUrl.replace(/\/+$/, '')}/${pathSuffix.replace(/^\/+/, '')}`
        : baseUrl);

    if (!targetUrl) {
      res.status(400).json({
        ok: false,
        error: 'N8N_WEBHOOK_BASE_URL is not configured on the server and no webhookUrl was provided.',
      });
      return;
    }

    const allowLocal = process.env.ALLOW_LOCAL_AI === 'true';
    const check = validateExternalHttpUrl(targetUrl, allowLocal);
    if (!check.ok || !check.url) {
      res.status(400).json({ ok: false, error: check.error ?? 'Invalid webhook URL.' });
      return;
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
      if (secret) {
        headers['X-Webhook-Secret'] = secret;
      }
      const upstream = await fetch(check.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          source: 'heimdal-v2',
          triggeredAt: new Date().toISOString(),
          payload: body.payload ?? {},
        }),
        signal: AbortSignal.timeout(10_000),
      });
      res.status(upstream.ok ? 200 : 502).json({
        ok: upstream.ok,
        status: upstream.status,
        message: upstream.ok
          ? 'n8n workflow webhook delivered.'
          : `n8n upstream returned HTTP ${upstream.status}.`,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach n8n endpoint.',
      });
    }
  });

  router.post('/test', async (req: AuthenticatedRequest, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const integrationId = typeof body.integrationId === 'string' ? body.integrationId.trim() : '';
    if (!integrationId) {
      res.status(400).json({ ok: false, error: 'integrationId is required.' });
      return;
    }

    if (integrationId === 'github') {
      const token = process.env.GITHUB_TOKEN?.trim();
      if (!token) {
        res.json({ ok: false, message: 'Awaiting GITHUB_TOKEN in server environment.' });
        return;
      }
      try {
        const ghRes = await fetch('https://api.github.com/user', {
          headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'heimdal-v2' },
          signal: AbortSignal.timeout(8000),
        });
        res.json({
          ok: ghRes.ok,
          message: ghRes.ok ? 'GitHub API token verified.' : `GitHub returned HTTP ${ghRes.status}.`,
        });
      } catch {
        res.json({ ok: false, message: 'GitHub network request failed.' });
      }
      return;
    }

    if (integrationId === 'telegram') {
      const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
      if (!token) {
        res.json({ ok: false, message: 'Awaiting TELEGRAM_BOT_TOKEN in server environment.' });
        return;
      }
      try {
        const tgRes = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
          signal: AbortSignal.timeout(8000),
        });
        res.json({
          ok: tgRes.ok,
          message: tgRes.ok ? 'Telegram bot token verified.' : `Telegram returned HTTP ${tgRes.status}.`,
        });
      } catch {
        res.json({ ok: false, message: 'Telegram verification failed.' });
      }
      return;
    }

    if (integrationId === 'whatsapp') {
      const token = process.env.WHATSAPP_BUSINESS_TOKEN?.trim();
      if (!token) {
        res.json({ ok: false, message: 'Awaiting WHATSAPP_BUSINESS_TOKEN in server environment.' });
        return;
      }
      const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
      const targetPath = phoneId ? `${encodeURIComponent(phoneId)}?fields=id` : 'me?fields=id';
      try {
        const waRes = await fetch(`https://graph.facebook.com/v21.0/${targetPath}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        });
        res.json({
          ok: waRes.ok,
          message: waRes.ok
            ? 'WhatsApp Business Cloud credentials verified.'
            : `WhatsApp Graph API returned HTTP ${waRes.status}.`,
        });
      } catch {
        res.json({ ok: false, message: 'WhatsApp Business API verification failed.' });
      }
      return;
    }

    if (integrationId === 'n8n') {
      const url = process.env.N8N_WEBHOOK_BASE_URL?.trim();
      if (!url) {
        res.json({
          ok: false,
          message: 'Awaiting N8N_WEBHOOK_BASE_URL in server environment.',
        });
        return;
      }
      const allowLocal = process.env.ALLOW_LOCAL_AI === 'true';
      const check = validateExternalHttpUrl(url, allowLocal);
      if (!check.ok || !check.url) {
        res.json({
          ok: false,
          message: check.error || 'Configured N8N_WEBHOOK_BASE_URL is invalid.',
        });
        return;
      }
      const hostname = new URL(check.url).hostname;
      res.json({
        ok: true,
        message: `n8n webhook base URL configured (${hostname}). Use Workflow Test Run to dispatch a payload.`,
      });
      return;
    }

    if (integrationId === 'google-calendar' || integrationId === 'gmail') {
      const oauthReady = Boolean(
        process.env.VITE_GOOGLE_CLIENT_ID?.trim() || process.env.VITE_SUPABASE_URL?.trim()
      );
      res.json({
        ok: oauthReady,
        message: oauthReady
          ? 'Client-side Google Workspace OAuth is available. Connect your Google account in Settings.'
          : 'Awaiting VITE_GOOGLE_CLIENT_ID (or Supabase Google OAuth) in client environment.',
      });
      return;
    }

    if (integrationId.startsWith('ai-')) {
      const providerRaw = integrationId.slice(3).trim().toLowerCase();
      if (providerRaw === 'openai') {
        res.status(400).json({
          ok: false,
          message: 'OpenAI API provider is disabled in HEIMDAL.',
        });
        return;
      }
      if (!VALID_AI_PROVIDER_IDS.has(providerRaw as AgentProviderId)) {
        res.status(400).json({ ok: false, message: `Unknown AI integration "${integrationId}".` });
        return;
      }
      const outcome = await testProviderConnection(
        providerRaw as AgentProviderId,
        undefined,
        req.authUser?.userId
      );
      res.json(outcome);
      return;
    }

    res.status(400).json({
      ok: false,
      message: `Unknown integration ID "${integrationId}".`,
    });
  });

  return router;
}
