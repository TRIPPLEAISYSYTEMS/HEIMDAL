export type LegalDocSectionId =
  | 'privacy'
  | 'terms'
  | 'refunds'
  | 'cookies'
  | 'business'
  | 'unsubscribe';

export interface LegalNavItem {
  id: LegalDocSectionId;
  label: string;
  path: string;
  shortDescription: string;
}

/**
 * Operator & business identity configuration.
 * Replace placeholder tokens before production launch.
 */
export const OPERATOR_CONFIG = {
  appName: 'Heimdal',
  businessName: '[YOUR BUSINESS NAME]',
  legalEntityType: '[LEGAL ENTITY TYPE — e.g. LLC / Ltd / Sole Proprietor]',
  supportEmail: '[SUPPORT EMAIL]',
  privacyEmail: '[PRIVACY EMAIL]',
  dpoContact: '[DATA PROTECTION CONTACT OR PRIVACY EMAIL]',
  jurisdiction: '[JURISDICTION]',
  registeredAddress: '[REGISTERED ADDRESS]',
  registrationNumber: '[BUSINESS REGISTRATION / TAX ID (IF APPLICABLE)]',
  minimumAgeHuman: 13,
  minimumAgeAdult: 18,
  effectiveDate: 'December 14, 2026',
  pricing: {
    agentPassUsdMonthly: 29,
    agentPassKesMonthly: 3770,
    usdToKesReferenceRate: 130,
    billingCadence: 'Monthly',
    cancellationNotice: 'Cancel anytime; no cancellation fees or lock-in contracts.',
    carrierFeeNote:
      'Safaricom M-Pesa standard mobile carrier transfer tariffs or card/FX conversion fees charged by your provider are separate from Heimdal.',
    refundWindowDays: 14,
  },
} as const;

export const LEGAL_NAV_ITEMS: LegalNavItem[] = [
  {
    id: 'privacy',
    label: 'Privacy Policy',
    path: '/privacy',
    shortDescription: 'How Heimdal handles workspace, account, AI proxy, and billing data.',
  },
  {
    id: 'terms',
    label: 'Terms of Service',
    path: '/terms',
    shortDescription: 'Rules for using Heimdal, AI assistants, custom modules, and agent APIs.',
  },
  {
    id: 'refunds',
    label: 'Refund & Cancellation',
    path: '/refunds',
    shortDescription: 'Upfront pricing terms, self-serve cancellation, and 14-day refund rules.',
  },
  {
    id: 'cookies',
    label: 'Cookie & Storage Policy',
    path: '/cookies',
    shortDescription: 'Breakdown of essential vs. optional browser cookies and local storage.',
  },
  {
    id: 'business',
    label: 'Business Details',
    path: '/business-details',
    shortDescription: 'Operator identity, contact channels, and governing jurisdiction.',
  },
  {
    id: 'unsubscribe',
    label: 'Email Unsubscribe',
    path: '/unsubscribe',
    shortDescription: 'Manage optional product emails or opt out in one click.',
  },
];

export interface CookieInventoryItem {
  name: string;
  mechanism: 'localStorage' | 'sessionStorage' | 'IndexedDB' | 'Service Worker' | 'HTTP / SDK';
  category: 'essential' | 'preferences' | 'diagnostics' | 'marketing';
  purpose: string;
  retention: string;
}

export const COOKIE_AND_STORAGE_INVENTORY: CookieInventoryItem[] = [
  {
    name: 'heimdal-auth-storage-v1 / Supabase Session',
    mechanism: 'IndexedDB',
    category: 'essential',
    purpose: 'Keeps you signed in securely across tabs and sessions.',
    retention: 'Until sign-out or account deletion',
  },
  {
    name: 'heimdal_consent_v1',
    mechanism: 'localStorage',
    category: 'essential',
    purpose: 'Stores your cookie and browser storage consent choices.',
    retention: '12 months or until cleared',
  },
  {
    name: 'heimdal_v2_workspace_* & heimdal-workspace-storage-v1',
    mechanism: 'IndexedDB',
    category: 'essential',
    purpose: 'Stores your workspace tasks, notes, and offline cache for instant local access.',
    retention: 'Until deleted or account purged',
  },
  {
    name: 'heimdal_attachments_v1',
    mechanism: 'IndexedDB',
    category: 'essential',
    purpose: 'Caches file attachments locally when working offline.',
    retention: 'Until attachment or account deletion',
  },
  {
    name: 'Heimdal PWA Cache',
    mechanism: 'Service Worker',
    category: 'essential',
    purpose: 'Caches core application shell assets for offline loading.',
    retention: 'Automatically updated on app release',
  },
  {
    name: 'heimdal_ui_prefs_v1 (theme, sidebar, quick settings)',
    mechanism: 'localStorage',
    category: 'preferences',
    purpose: 'Remembers non-essential visual theme and UI layout preferences locally.',
    retention: 'Until cleared or consent withdrawn',
  },
  {
    name: 'heimdal_optional_diagnostics_v1',
    mechanism: 'localStorage',
    category: 'diagnostics',
    purpose: 'Optional client performance/UX diagnostics. Never written unless explicitly enabled.',
    retention: 'Cleared immediately when disabled',
  },
  {
    name: 'heimdal_marketing_comms_state',
    mechanism: 'localStorage',
    category: 'marketing',
    purpose: 'Stores optional product update opt-in state. Disabled by default.',
    retention: 'Until unsubscribed or deleted',
  },
];

export const THIRD_PARTY_SDKS_DISCLOSURE = [
  {
    name: 'Supabase (@supabase/supabase-js)',
    role: 'Authentication, PostgreSQL cloud sync, and encrypted attachment storage',
    gating: 'Active only when Supabase env variables are configured and you sign in.',
  },
  {
    name: 'Google Gemini / Anthropic / OpenAI / OpenRouter / Groq / xAI (Server Proxy)',
    role: 'Optional AI assistant responses initiated explicitly by your prompt',
    gating: 'Server-side only; zero requests sent unless you trigger an AI action.',
  },
  {
    name: 'Google Identity Services (GIS)',
    role: 'Optional Google Calendar / Gmail / Drive / Tasks connection',
    gating: 'Only loaded/invoked if you click Connect Google Workspace in Settings.',
  },
  {
    name: 'Safaricom M-Pesa Daraja API (Server Proxy)',
    role: 'Optional KES mobile money checkout for Autonomous Agent Pass',
    gating: 'Server-side only; triggered solely when you submit a checkout phone number.',
  },
  {
    name: 'Google Fonts CDN',
    role: 'Loads Space Grotesk, Plus Jakarta Sans, and JetBrains Mono fonts',
    gating: 'Standard CSS font stylesheet; no cookies or tracking scripts.',
  },
] as const;

export function parseLegalSectionFromLocation(
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
  hash = typeof window !== 'undefined' ? window.location.hash : ''
): LegalDocSectionId | null {
  const cleanHash = hash.replace(/^#\/?/, '').toLowerCase();
  const cleanPath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const candidate = cleanHash || cleanPath;

  if (candidate === 'privacy' || candidate === 'privacy-policy') return 'privacy';
  if (candidate === 'terms' || candidate === 'terms-of-service') return 'terms';
  if (candidate === 'refunds' || candidate === 'refund-policy') return 'refunds';
  if (candidate === 'cookies' || candidate === 'cookie-policy') return 'cookies';
  if (candidate === 'business' || candidate === 'business-details' || candidate === 'legal') return 'business';
  if (candidate === 'unsubscribe') return 'unsubscribe';
  return null;
}
