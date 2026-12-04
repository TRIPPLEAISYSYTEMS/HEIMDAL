import type { ExecutedAgentAction } from './agentExecutor';
import { safeHttpsUrl } from './workspaceSync';
import { supabase } from './supabase';
import type { DomainRoute } from '../types/neuralTrack';

export interface AgentUiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  attachmentNames?: string[];
  actions?: ExecutedAgentAction[];
  providerName?: string;
  modelUsed?: string;
  isError?: boolean;
}

const AGENT_CHAT_PREFIX = 'heimdal_agent_chat_v2_';
const LEGACY_AGENT_CHAT_KEY = 'heimdal_agent_chat_v1';
const AGENT_CHAT_PENDING_KEY = 'heimdal_agent_chat_pending_v2';
const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_MESSAGES = 60;
const MAX_CHAT_BYTES = 450_000;

const VALID_ROUTES = new Set<DomainRoute>([
  'command-center',
  'school',
  'ventures',
  'clients',
  'wellness',
  'waitlist',
  'history',
  'calendar-tasks',
  'agent',
]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function normalizeUid(uid: string | null | undefined): string | null {
  if (typeof uid !== 'string') return null;
  return SAFE_UID_PATTERN.test(uid) ? uid : null;
}

function clampStr(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

function sanitizeActions(raw: unknown): ExecutedAgentAction[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: ExecutedAgentAction[] = [];
  for (let i = 0; i < raw.length && out.length < 20; i += 1) {
    const entry = raw[i];
    if (!isPlainRecord(entry)) continue;
    const routeTarget =
      typeof entry.routeTarget === 'string' && VALID_ROUTES.has(entry.routeTarget as DomainRoute)
        ? (entry.routeTarget as DomainRoute)
        : undefined;
    out.push({
      id: clampStr(entry.id, `act-${i}`, 128),
      name: clampStr(entry.name, 'workspace_action', 120),
      summary: clampStr(entry.summary, 'Executed action', 320),
      ok: Boolean(entry.ok),
      result: null,
      ...(routeTarget ? { routeTarget } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

function jsonByteSize(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

export function sanitizeAgentUiMessages(raw: unknown): AgentUiMessage[] {
  if (!Array.isArray(raw)) return [];
  const slice = raw.slice(-MAX_MESSAGES);
  const out: AgentUiMessage[] = [];

  for (let i = 0; i < slice.length; i += 1) {
    const item = slice[i];
    if (!isPlainRecord(item)) continue;
    const role: AgentUiMessage['role'] = item.role === 'user' ? 'user' : 'assistant';
    const text = clampStr(item.text, '', 16000);
    if (!text.trim() && !Array.isArray(item.actions)) continue;

    const attachmentNames = Array.isArray(item.attachmentNames)
      ? item.attachmentNames
          .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
          .map((n) => n.slice(0, 200))
          .slice(0, 10)
      : undefined;

    const actions = sanitizeActions(item.actions);
    const msg: AgentUiMessage = {
      id: clampStr(item.id, `msg-${i}`, 128) || `msg-${i}`,
      role,
      text,
      createdAt: clampStr(item.createdAt, '', 32),
      ...(attachmentNames && attachmentNames.length > 0 ? { attachmentNames } : {}),
      ...(actions ? { actions } : {}),
      ...(typeof item.providerName === 'string' && item.providerName
        ? { providerName: item.providerName.slice(0, 80) }
        : {}),
      ...(typeof item.modelUsed === 'string' && item.modelUsed
        ? { modelUsed: item.modelUsed.slice(0, 120) }
        : {}),
      ...(item.isError ? { isError: true } : {}),
    };
    out.push(msg);
  }

  while (out.length > 1 && jsonByteSize(out) > MAX_CHAT_BYTES) {
    out.shift();
  }
  return out;
}

function getChatStorageKey(uid: string | null | undefined): string {
  const safeUid = normalizeUid(uid);
  return `${AGENT_CHAT_PREFIX}${safeUid ?? 'local'}`;
}

export function loadLocalAgentMessages(uid: string | null | undefined): AgentUiMessage[] {
  try {
    const safeUid = normalizeUid(uid);
    const key = getChatStorageKey(safeUid);
    const raw = localStorage.getItem(key);
    if (raw) {
      return sanitizeAgentUiMessages(JSON.parse(raw));
    }

    // One-time migration from legacy unscoped key
    const legacyRaw = localStorage.getItem(LEGACY_AGENT_CHAT_KEY);
    if (legacyRaw) {
      const migrated = sanitizeAgentUiMessages(JSON.parse(legacyRaw));
      localStorage.removeItem(LEGACY_AGENT_CHAT_KEY);
      if (migrated.length > 0) {
        localStorage.setItem(key, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // Ignore storage read issues
  }
  return [];
}

export function saveLocalAgentMessages(
  uid: string | null | undefined,
  messages: AgentUiMessage[],
  markPending?: boolean
): void {
  try {
    const safeUid = normalizeUid(uid);
    const sanitized = sanitizeAgentUiMessages(messages);
    localStorage.setItem(getChatStorageKey(safeUid), JSON.stringify(sanitized));

    if (markPending === true) {
      localStorage.setItem(
        AGENT_CHAT_PENDING_KEY,
        JSON.stringify({ uid: safeUid, updatedAt: Date.now() })
      );
    } else if (markPending === false) {
      clearPendingAgentMessages(safeUid);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function hasPendingAgentMessages(uid: string | null | undefined): boolean {
  try {
    const safeUid = normalizeUid(uid);
    const raw = localStorage.getItem(AGENT_CHAT_PENDING_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { uid?: unknown } | null;
    const pendingUid = normalizeUid(parsed?.uid as string | null | undefined);
    return pendingUid === null || pendingUid === safeUid;
  } catch {
    return false;
  }
}

export function clearPendingAgentMessages(forUid?: string | null): void {
  try {
    if (forUid === undefined) {
      localStorage.removeItem(AGENT_CHAT_PENDING_KEY);
      return;
    }
    const safeUid = normalizeUid(forUid);
    const raw = localStorage.getItem(AGENT_CHAT_PENDING_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { uid?: unknown } | null;
    const pendingUid = normalizeUid(parsed?.uid as string | null | undefined);
    if (pendingUid === null || pendingUid === safeUid) {
      localStorage.removeItem(AGENT_CHAT_PENDING_KEY);
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function fetchSupabaseAgentMessages(
  uid: string
): Promise<{ ok: boolean; messages: AgentUiMessage[] | null }> {
  const safeUid = normalizeUid(uid);
  if (!safeUid || !supabase) {
    return { ok: false, messages: null };
  }
  try {
    const { data, error } = await supabase
      .from('agent_conversations')
      .select('messages')
      .eq('user_id', safeUid)
      .maybeSingle();

    if (error) {
      return { ok: false, messages: null };
    }
    if (!data) {
      return { ok: true, messages: null };
    }
    return {
      ok: true,
      messages: sanitizeAgentUiMessages(data.messages),
    };
  } catch {
    return { ok: false, messages: null };
  }
}

export async function upsertSupabaseAgentMessages(
  uid: string,
  messages: AgentUiMessage[],
  userProfile?: {
    email?: string | null;
    displayName?: string | null;
    photoURL?: string | null;
  }
): Promise<boolean> {
  const safeUid = normalizeUid(uid);
  if (!safeUid || !supabase) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const sanitized = sanitizeAgentUiMessages(messages);

  const attemptUpsert = async () =>
    supabase!
      .from('agent_conversations')
      .upsert(
        {
          user_id: safeUid,
          messages: sanitized,
        },
        { onConflict: 'user_id' }
      );

  try {
    let { error } = await attemptUpsert();
    if (error && userProfile?.email) {
      // Ensure parent profile row exists if agent messages save before workspace initial upsert
      await supabase.from('profiles').upsert(
        {
          id: safeUid,
          email: userProfile.email.slice(0, 254),
          display_name: (
            userProfile.displayName ??
            userProfile.email.split('@')[0] ??
            'Operator'
          ).slice(0, 120),
          avatar_url: safeHttpsUrl(userProfile.photoURL, 512),
        },
        { onConflict: 'id' }
      );
      const retry = await attemptUpsert();
      error = retry.error;
    }

    if (error) {
      return false;
    }

    clearPendingAgentMessages(safeUid);
    return true;
  } catch {
    return false;
  }
}

export function subscribeSupabaseAgentMessages(
  uid: string,
  onRemoteMessages: (messages: AgentUiMessage[]) => void
): () => void {
  const safeUid = normalizeUid(uid);
  if (!safeUid || !supabase) {
    return () => {};
  }

  const client = supabase;
  const channel = client
    .channel(`heimdal-agent-chat:${safeUid}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'agent_conversations',
        filter: `user_id=eq.${safeUid}`,
      },
      (change) => {
        if (hasPendingAgentMessages(safeUid)) return;
        if (change.eventType === 'DELETE') {
          onRemoteMessages([]);
          return;
        }
        const nextRow = change.new as { messages?: unknown } | null;
        if (nextRow && 'messages' in nextRow) {
          onRemoteMessages(sanitizeAgentUiMessages(nextRow.messages));
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
