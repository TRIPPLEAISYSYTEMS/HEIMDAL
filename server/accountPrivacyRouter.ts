import express from 'express';
import { z } from 'zod';
import { deleteAgentAccount } from './agentIdentity.ts';
import { deleteOwnerMpesaInvoices } from './mpesaBilling.ts';
import {
  getSupabaseAdminClient,
  type AuthenticatedRequest,
} from './ai/authMiddleware.ts';
import { setOllamaEndpointForUser } from './ai/providers/ollamaProvider.ts';
import { sharedQuotaManager } from './ai/quotaManager.ts';
import { sharedPilotHub } from './pilot/pilotHub.ts';

export interface CommunicationPreferenceRecord {
  marketingEmails: boolean;
  productUpdates: boolean;
  unsubscribedAt: string | null;
  updatedAt: string;
}

const commPrefsByUserId = new Map<string, CommunicationPreferenceRecord>();
const unsubscribedEmails = new Map<string, string>();

const UpdateCommsSchema = z.object({
  marketingEmails: z.boolean().optional(),
  productUpdates: z.boolean().optional(),
});

const UnsubscribeEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

function defaultCommPrefs(): CommunicationPreferenceRecord {
  return {
    marketingEmails: false,
    productUpdates: false,
    unsubscribedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export function initializeCommPrefsForNewAccount(
  userId: string,
  email: string | undefined,
  marketingOptIn: boolean
): void {
  const nowIso = new Date().toISOString();
  commPrefsByUserId.set(userId, {
    marketingEmails: marketingOptIn,
    productUpdates: marketingOptIn,
    unsubscribedAt: null,
    updatedAt: nowIso,
  });
  if (marketingOptIn && email) {
    unsubscribedEmails.delete(email.toLowerCase());
  }
}

export function getStoredCommPrefsForUser(
  userId: string,
  email?: string
): CommunicationPreferenceRecord {
  const existing = commPrefsByUserId.get(userId);
  if (existing) return existing;
  if (email && unsubscribedEmails.has(email.toLowerCase())) {
    return {
      marketingEmails: false,
      productUpdates: false,
      unsubscribedAt: unsubscribedEmails.get(email.toLowerCase()) ?? null,
      updatedAt: new Date().toISOString(),
    };
  }
  return defaultCommPrefs();
}

export function createPrivacyPublicRouter() {
  const router = express.Router();

  router.post('/unsubscribe', async (req, res) => {
    const parsed = UnsubscribeEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'Enter a valid email address to unsubscribe.',
      });
      return;
    }

    const email = parsed.data.email;
    const nowIso = new Date().toISOString();
    unsubscribedEmails.set(email, nowIso);

    const admin = getSupabaseAdminClient();
    if (admin) {
      try {
        const { data: prof } = await admin
          .from('profiles')
          .select('id')
          .ilike('email', email)
          .maybeSingle();

        if (prof?.id) {
          commPrefsByUserId.set(prof.id, {
            marketingEmails: false,
            productUpdates: false,
            unsubscribedAt: nowIso,
            updatedAt: nowIso,
          });
          await admin
            .from('user_preferences')
            .update({
              marketing_opt_in: false,
              product_updates_opt_in: false,
              unsubscribed_at: nowIso,
              consent_updated_at: nowIso,
            })
            .eq('user_id', prof.id);
        }
      } catch {
        // Do not expose internal DB errors or account existence on public endpoint
      }
    }

    res.json({
      ok: true,
      email,
      unsubscribedAt: nowIso,
      message: `Opt-out preference saved for ${email}. Optional product and marketing emails are disabled.`,
    });
  });

  return router;
}

export function createPrivacyProtectedRouter() {
  const router = express.Router();

  router.get('/communications', async (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.userId;
    const email = req.authUser?.email;
    let prefs = getStoredCommPrefsForUser(userId, email);

    const admin = getSupabaseAdminClient();
    if (admin && req.authUser?.authMethod === 'supabase_jwt') {
      try {
        const { data } = await admin
          .from('user_preferences')
          .select('marketing_opt_in, product_updates_opt_in, unsubscribed_at, consent_updated_at')
          .eq('user_id', userId)
          .maybeSingle();

        if (data) {
          prefs = {
            marketingEmails: Boolean(data.marketing_opt_in),
            productUpdates: Boolean(data.product_updates_opt_in),
            unsubscribedAt:
              typeof data.unsubscribed_at === 'string' ? data.unsubscribed_at : null,
            updatedAt:
              typeof data.consent_updated_at === 'string'
                ? data.consent_updated_at
                : new Date().toISOString(),
          };
          commPrefsByUserId.set(userId, prefs);
        }
      } catch {
        // Fallback to in-memory preference state
      }
    }

    res.json({ ok: true, preferences: prefs });
  });

  router.patch('/communications', async (req: AuthenticatedRequest, res) => {
    const parsed = UpdateCommsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid communication preferences payload.' });
      return;
    }

    const userId = req.authUser!.userId;
    const email = req.authUser?.email;
    const prev = getStoredCommPrefsForUser(userId, email);
    const nowIso = new Date().toISOString();

    const marketingEmails =
      parsed.data.marketingEmails !== undefined
        ? parsed.data.marketingEmails
        : prev.marketingEmails;
    const productUpdates =
      parsed.data.productUpdates !== undefined
        ? parsed.data.productUpdates
        : prev.productUpdates;

    const next: CommunicationPreferenceRecord = {
      marketingEmails,
      productUpdates,
      unsubscribedAt: !marketingEmails && !productUpdates ? nowIso : null,
      updatedAt: nowIso,
    };

    commPrefsByUserId.set(userId, next);
    if (email) {
      if (!marketingEmails && !productUpdates) {
        unsubscribedEmails.set(email.toLowerCase(), nowIso);
      } else {
        unsubscribedEmails.delete(email.toLowerCase());
      }
    }

    const admin = getSupabaseAdminClient();
    if (admin && req.authUser?.authMethod === 'supabase_jwt') {
      try {
        await admin
          .from('user_preferences')
          .update({
            marketing_opt_in: marketingEmails,
            product_updates_opt_in: productUpdates,
            unsubscribed_at: next.unsubscribedAt,
            consent_updated_at: nowIso,
          })
          .eq('user_id', userId);
      } catch {
        // Continue with server state update
      }
    }

    res.json({ ok: true, preferences: next });
  });

  return router;
}

export async function handleDeleteAccountRequest(
  req: AuthenticatedRequest,
  res: express.Response
): Promise<void> {
  const userId = req.authUser!.userId;
  const authMethod = req.authUser!.authMethod;

  const agentSummary = deleteAgentAccount(userId);
  const pilotSummary = sharedPilotHub.deleteUserData(userId);
  const deletedInvoices = deleteOwnerMpesaInvoices(userId);
  setOllamaEndpointForUser(userId, '');
  sharedQuotaManager.clearUserData(userId);
  commPrefsByUserId.delete(userId);

  let supabaseTablesCleared = false;
  let supabaseStorageCleared = false;
  let supabaseAuthUserDeleted = false;

  const admin = getSupabaseAdminClient();
  if (admin && authMethod === 'supabase_jwt') {
    try {
      const { data: files } = await admin.storage
        .from('workspace-attachments')
        .list(userId, { limit: 1000 });
      if (files && files.length > 0) {
        const paths = files.filter((f) => f.name).map((f) => `${userId}/${f.name}`);
        if (paths.length > 0) {
          await admin.storage.from('workspace-attachments').remove(paths);
        }
      }
      supabaseStorageCleared = true;
    } catch {
      // Storage cleanup best effort; client also runs clearUserCloudAttachments
    }

    try {
      await admin.from('heimdal_v2_snapshots').delete().eq('user_id', userId);
      await admin.from('workspaces').delete().eq('user_id', userId);
      await admin.from('agent_conversations').delete().eq('user_id', userId);
      await admin.from('user_preferences').delete().eq('user_id', userId);
      await admin.from('profiles').delete().eq('id', userId);
      supabaseTablesCleared = true;
    } catch {
      // Fallback RPC delete_my_account_data runs client-side
    }

    try {
      const { error: delAuthErr } = await admin.auth.admin.deleteUser(userId);
      if (!delAuthErr) {
        supabaseAuthUserDeleted = true;
      }
    } catch {
      // Client still purges tables/storage and signs out
    }
  }

  res.json({
    ok: true,
    deletedUserId: userId,
    deletedAt: new Date().toISOString(),
    summary: {
      ...agentSummary,
      ...pilotSummary,
      deletedInvoices,
      supabaseTablesCleared,
      supabaseStorageCleared,
      supabaseAuthUserDeleted,
    },
  });
}
