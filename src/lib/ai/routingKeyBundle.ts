/**
 * Shared OpenUltron-style routing key bundle for Heimdal.
 * Strictly holds AI routing credentials only (NVIDIA NIM key pool + optional OmniRoute gateway).
 * Personal integration secrets (Mail, Calendar, Stripe, Supabase, etc.) never enter this bundle.
 */

export const ROUTING_BUNDLE_STORAGE_KEY = 'heimdal_routing_bundle_v1';
export const LEGACY_BYOK_STORAGE_KEY = 'heimdal_byok_keys_v1';
export const ROUTING_BUNDLE_UPDATED_EVENT = 'heimdal:routing-bundle-updated';

export const DEFAULT_OMNIROUTE_COMBO = 'heimdal-free';

export const DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN = [
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'google/gemma-3-12b-it',
] as const;

export interface RoutingKeyBundle {
  nvidiaApiKeys: string[];
  omniRouteUrl?: string;
  omniRouteApiKey?: string;
  omniRouteModel?: string;
  preferredModel?: string;
  updatedAt: string;
}

export interface ComboHopPreview {
  kind: 'omniroute' | 'nvidia';
  label: string;
  modelId: string;
  keySlot?: number;
  totalKeys?: number;
  coolingDown?: boolean;
}

export interface KeyProbeResult {
  kind: 'omniroute' | 'nvidia';
  label: string;
  ok: boolean;
  latencyMs: number;
  message: string;
  errorCode?: string;
}

export function splitRoutingApiKeys(rawValue?: string | string[]): string[] {
  const parts: string[] = [];
  if (Array.isArray(rawValue)) {
    for (const item of rawValue) {
      if (typeof item === 'string') {
        parts.push(...item.split(/[\s,;]+/));
      }
    }
  } else if (typeof rawValue === 'string') {
    parts.push(...rawValue.split(/[\s,;]+/));
  }
  const cleaned = parts.map((k) => k.trim()).filter((k) => k.length > 0);
  return Array.from(new Set(cleaned));
}

export function maskRoutingKeyPreview(rawSecret?: string): string {
  const s = rawSecret?.trim() ?? '';
  if (!s) return '';
  if (s.length <= 4) return '••••';
  if (s.length < 12) return `••••${s.slice(-4)}`;
  return `${s.slice(0, 5)}••••${s.slice(-4)}`;
}

export function sanitizeRoutingKeyBundle(raw: unknown): RoutingKeyBundle {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const nvidiaApiKeys = splitRoutingApiKeys(
    Array.isArray(obj.nvidiaApiKeys)
      ? obj.nvidiaApiKeys.filter((k): k is string => typeof k === 'string')
      : typeof obj.nvidiaApiKeys === 'string'
      ? obj.nvidiaApiKeys
      : []
  ).slice(0, 10);

  const omniRouteUrl =
    typeof obj.omniRouteUrl === 'string' && obj.omniRouteUrl.trim()
      ? obj.omniRouteUrl.trim().slice(0, 500)
      : undefined;
  const omniRouteApiKey =
    typeof obj.omniRouteApiKey === 'string' && obj.omniRouteApiKey.trim()
      ? obj.omniRouteApiKey.trim().slice(0, 500)
      : undefined;
  const omniRouteModel =
    typeof obj.omniRouteModel === 'string' && obj.omniRouteModel.trim()
      ? obj.omniRouteModel.trim().slice(0, 160)
      : undefined;
  const preferredModel =
    typeof obj.preferredModel === 'string' && obj.preferredModel.trim()
      ? obj.preferredModel.trim().slice(0, 160)
      : undefined;
  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : new Date().toISOString();

  return {
    nvidiaApiKeys,
    ...(omniRouteUrl ? { omniRouteUrl } : {}),
    ...(omniRouteApiKey ? { omniRouteApiKey } : {}),
    ...(omniRouteModel ? { omniRouteModel } : {}),
    ...(preferredModel ? { preferredModel } : {}),
    updatedAt,
  };
}

export function loadRoutingKeyBundle(): RoutingKeyBundle {
  if (typeof window === 'undefined') {
    return { nvidiaApiKeys: [], updatedAt: new Date(0).toISOString() };
  }
  try {
    const raw = window.localStorage.getItem(ROUTING_BUNDLE_STORAGE_KEY);
    if (raw) {
      return sanitizeRoutingKeyBundle(JSON.parse(raw));
    }
    // Auto-migrate legacy BYOK nvidia key entries once so existing keys keep working seamlessly.
    const legacyRaw =
      window.localStorage.getItem(LEGACY_BYOK_STORAGE_KEY) ||
      window.sessionStorage.getItem(LEGACY_BYOK_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Record<string, { apiKey?: string; baseUrl?: string }>;
      const nvidiaKeys = splitRoutingApiKeys(legacy?.nvidia?.apiKey);
      if (nvidiaKeys.length > 0) {
        const migrated: RoutingKeyBundle = {
          nvidiaApiKeys: nvidiaKeys,
          updatedAt: new Date().toISOString(),
        };
        window.localStorage.setItem(ROUTING_BUNDLE_STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { nvidiaApiKeys: [], updatedAt: new Date(0).toISOString() };
}

export function saveRoutingKeyBundle(
  bundle: RoutingKeyBundle,
  options?: { emitEvent?: boolean }
): RoutingKeyBundle {
  const clean = sanitizeRoutingKeyBundle({
    ...bundle,
    updatedAt: bundle.updatedAt || new Date().toISOString(),
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ROUTING_BUNDLE_STORAGE_KEY, JSON.stringify(clean));
      if (options?.emitEvent !== false) {
        window.dispatchEvent(new CustomEvent(ROUTING_BUNDLE_UPDATED_EVENT, { detail: clean }));
      }
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function clearRoutingKeyBundle(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ROUTING_BUNDLE_STORAGE_KEY);
    window.dispatchEvent(
      new CustomEvent(ROUTING_BUNDLE_UPDATED_EVENT, {
        detail: { nvidiaApiKeys: [], updatedAt: new Date().toISOString() },
      })
    );
  } catch {
    // Ignore
  }
}

export function mergeIncomingRoutingBundle(
  incomingRaw: unknown
): { updated: boolean; bundle: RoutingKeyBundle } {
  const incoming = sanitizeRoutingKeyBundle(incomingRaw);
  const current = loadRoutingKeyBundle();
  const currentTs = Date.parse(current.updatedAt) || 0;
  const incomingTs = Date.parse(incoming.updatedAt) || 0;

  if (incomingTs <= currentTs && current.nvidiaApiKeys.length > 0 && !incoming.omniRouteUrl) {
    return { updated: false, bundle: current };
  }
  const merged = saveRoutingKeyBundle(
    {
      nvidiaApiKeys:
        incoming.nvidiaApiKeys.length > 0 ? incoming.nvidiaApiKeys : current.nvidiaApiKeys,
      omniRouteUrl: incoming.omniRouteUrl ?? current.omniRouteUrl,
      omniRouteApiKey: incoming.omniRouteApiKey ?? current.omniRouteApiKey,
      omniRouteModel: incoming.omniRouteModel ?? current.omniRouteModel,
      preferredModel: incoming.preferredModel ?? current.preferredModel,
      updatedAt: incoming.updatedAt,
    },
    { emitEvent: true }
  );
  return { updated: true, bundle: merged };
}
