export type ConsentCategory = 'essential' | 'preferences' | 'diagnostics' | 'marketing';

export interface ConsentPreferences {
  essential: true;
  preferences: boolean;
  diagnostics: boolean;
  marketing: boolean;
  updatedAt: string | null;
  version: number;
}

export const CONSENT_STORAGE_KEY = 'heimdal_consent_v1';
export const OPTIONAL_DIAGNOSTICS_KEY = 'heimdal_optional_diagnostics_v1';
export const UI_PREFS_STORAGE_KEY = 'heimdal_ui_prefs_v1';

export const DEFAULT_CONSENT_PREFERENCES: ConsentPreferences = {
  essential: true,
  preferences: false,
  diagnostics: false,
  marketing: false,
  updatedAt: null,
  version: 1,
};

const listeners = new Set<(prefs: ConsentPreferences) => void>();
const modalListeners = new Set<(openPreferences: boolean) => void>();

function safeGetStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getConsentPreferences(): ConsentPreferences {
  const storage = safeGetStorage();
  if (!storage) return { ...DEFAULT_CONSENT_PREFERENCES };
  try {
    const raw = storage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONSENT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<ConsentPreferences>;
    return {
      essential: true,
      preferences: Boolean(parsed.preferences),
      diagnostics: Boolean(parsed.diagnostics),
      marketing: Boolean(parsed.marketing),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      version: 1,
    };
  } catch {
    return { ...DEFAULT_CONSENT_PREFERENCES };
  }
}

export function hasSavedConsentDecision(): boolean {
  const prefs = getConsentPreferences();
  return Boolean(prefs.updatedAt);
}

export function hasConsentFor(category: ConsentCategory): boolean {
  if (category === 'essential') return true;
  const prefs = getConsentPreferences();
  if (!prefs.updatedAt) return false;
  return Boolean(prefs[category]);
}

export function saveConsentPreferences(
  input: Pick<ConsentPreferences, 'preferences' | 'diagnostics' | 'marketing'>
): ConsentPreferences {
  const next: ConsentPreferences = {
    essential: true,
    preferences: Boolean(input.preferences),
    diagnostics: Boolean(input.diagnostics),
    marketing: Boolean(input.marketing),
    updatedAt: new Date().toISOString(),
    version: 1,
  };

  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
      if (!next.diagnostics) {
        storage.removeItem(OPTIONAL_DIAGNOSTICS_KEY);
      }
      if (!next.preferences) {
        storage.removeItem(UI_PREFS_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota / privacy mode failures gracefully
    }
  }

  listeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // Ignore subscriber error
    }
  });
  return next;
}

export function acceptAllConsent(): ConsentPreferences {
  return saveConsentPreferences({
    preferences: true,
    diagnostics: true,
    marketing: true,
  });
}

export function acceptEssentialOnlyConsent(): ConsentPreferences {
  return saveConsentPreferences({
    preferences: false,
    diagnostics: false,
    marketing: false,
  });
}

export function clearStoredConsentPreferences(): void {
  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.removeItem(CONSENT_STORAGE_KEY);
      storage.removeItem(OPTIONAL_DIAGNOSTICS_KEY);
      storage.removeItem(UI_PREFS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  const reset = { ...DEFAULT_CONSENT_PREFERENCES };
  listeners.forEach((listener) => listener(reset));
}

export function subscribeConsentChanges(listener: (prefs: ConsentPreferences) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function openConsentPreferencesModal(): void {
  modalListeners.forEach((listener) => listener(true));
}

export function subscribeConsentModalTrigger(listener: (openPreferences: boolean) => void): () => void {
  modalListeners.add(listener);
  return () => modalListeners.delete(listener);
}

/**
 * Consent-gated optional client storage helper. Never writes non-essential keys unless consented.
 */
export function setConsentedOptionalItem(
  category: Exclude<ConsentCategory, 'essential'>,
  key: string,
  value: string
): boolean {
  if (!hasConsentFor(category)) return false;
  const storage = safeGetStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
