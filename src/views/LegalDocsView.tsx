import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Cookie,
  FileText,
  MailX,
  ReceiptText,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  COOKIE_AND_STORAGE_INVENTORY,
  LEGAL_NAV_ITEMS,
  LegalDocSectionId,
  OPERATOR_CONFIG,
  THIRD_PARTY_SDKS_DISCLOSURE,
  parseLegalSectionFromLocation,
} from '../config/legalConfig';
import { openConsentPreferencesModal } from '../lib/consentManager';
import { unsubscribeEmailClient } from '../lib/ai/aiApiClient';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { openReleaseNotesModal } from '../components/ReleaseNotesModal';
import { APP_RELEASE_VERSION } from '../data/releaseNotes';

const legalOpenListeners = new Set<(section: LegalDocSectionId) => void>();

export function openLegalDocument(section: LegalDocSectionId = 'privacy'): void {
  if (typeof window !== 'undefined') {
    const item = LEGAL_NAV_ITEMS.find((entry) => entry.id === section);
    if (item) {
      const targetHash = `#${section}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${targetHash}`);
      }
    }
  }
  legalOpenListeners.forEach((listener) => listener(section));
}

export const LegalFooterStrip: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <footer
      aria-label="Legal, Privacy & Business Information"
      className={`border-t border-outline-variant/60 pt-4 pb-2 text-body-sm text-on-surface-variant ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {LEGAL_NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                openLegalDocument(item.id);
              }}
              className="text-on-surface-variant hover:text-primary underline underline-offset-2 transition-colors"
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => openConsentPreferencesModal()}
            className="text-on-surface-variant hover:text-primary underline underline-offset-2 transition-colors cursor-pointer"
          >
            Cookie Preferences
          </button>
          <button
            type="button"
            onClick={() => openReleaseNotesModal('updates')}
            className="text-on-surface-variant hover:text-primary underline underline-offset-2 transition-colors cursor-pointer tabular-nums"
          >
            Release Notes (v{APP_RELEASE_VERSION})
          </button>
          <button
            type="button"
            onClick={() => openReleaseNotesModal('security')}
            className="text-on-surface-variant hover:text-primary underline underline-offset-2 transition-colors cursor-pointer"
          >
            Security Checklist
          </button>
        </div>
        <span className="text-[11px] text-on-surface-variant">
          Operated by {OPERATOR_CONFIG.businessName} · {OPERATOR_CONFIG.supportEmail}
        </span>
      </div>
    </footer>
  );
};

interface LegalDocsModalProps {
  onNavigateSettingsDeletion?: () => void;
}

export const LegalDocsModal: React.FC<LegalDocsModalProps> = ({ onNavigateSettingsDeletion }) => {
  const [activeSection, setActiveSection] = useState<LegalDocSectionId | null>(() =>
    parseLegalSectionFromLocation()
  );
  const [unsubEmail, setUnsubEmail] = useState('');
  const [unsubState, setUnsubState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [unsubMessage, setUnsubMessage] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setActiveSection(null);
    if (typeof window !== 'undefined' && window.location.hash && parseLegalSectionFromLocation()) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  useFocusTrap(dialogRef, activeSection !== null, close);

  useEffect(() => {
    const syncFromUrl = () => {
      const parsed = parseLegalSectionFromLocation();
      if (parsed) setActiveSection(parsed);
    };
    const handleOpen = (section: LegalDocSectionId) => {
      setActiveSection(section);
    };

    legalOpenListeners.add(handleOpen);
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      legalOpenListeners.delete(handleOpen);
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, []);

  if (!activeSection) return null;

  const sectionIcons: Record<LegalDocSectionId, React.ReactNode> = {
    privacy: <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />,
    terms: <Scale className="w-4 h-4 shrink-0" aria-hidden="true" />,
    refunds: <ReceiptText className="w-4 h-4 shrink-0" aria-hidden="true" />,
    cookies: <Cookie className="w-4 h-4 shrink-0" aria-hidden="true" />,
    business: <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
    unsubscribe: <MailX className="w-4 h-4 shrink-0" aria-hidden="true" />,
  };

  const handleUnsubscribeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = unsubEmail.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setUnsubState('error');
      setUnsubMessage('Please enter a valid email address.');
      return;
    }

    setUnsubState('loading');
    setUnsubMessage(null);
    try {
      const data = await unsubscribeEmailClient(cleaned);
      setUnsubState('done');
      setUnsubMessage(
        data.message ||
          `Opt-out recorded for ${cleaned}. Essential transactional/security notices (like password resets) remain active only while you hold an account.`
      );
    } catch (err) {
      setUnsubState('error');
      setUnsubMessage(err instanceof Error ? err.message : 'Unable to complete unsubscribe request.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#020614]/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-docs-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-4xl max-h-[90vh] glass-modal rounded-2xl border border-outline-variant flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-outline-variant flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <div>
              <h2 id="legal-docs-modal-title" className="font-headline text-headline-md text-on-surface">
                Legal, Privacy &amp; Operator Policies
              </h2>
              <p className="text-[12px] text-on-surface-variant">
                Effective {OPERATOR_CONFIG.effectiveDate} · {OPERATOR_CONFIG.appName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close legal documentation modal"
            className="min-h-[36px] min-w-[36px] rounded-lg glass-btn flex items-center justify-center text-on-surface cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          <nav
            aria-label="Policy sections"
            className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-outline-variant p-3 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto"
          >
            {LEGAL_NAV_ITEMS.map((item) => {
              const selected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => openLegalDocument(item.id)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-left text-label-lg whitespace-nowrap md:whitespace-normal transition-colors cursor-pointer ${
                    selected
                      ? 'glass-btn-cyan text-on-primary-container font-semibold'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                  }`}
                >
                  {sectionIcons[item.id]}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-body-md text-on-surface">
            {activeSection === 'privacy' && (
              <article className="space-y-4">
                <header>
                  <h3 className="font-headline text-headline-lg text-on-surface">Privacy Policy</h3>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Operated by {OPERATOR_CONFIG.businessName} · Contact: {OPERATOR_CONFIG.privacyEmail}
                  </p>
                </header>

                <section className="space-y-2">
                  <h4 className="font-title text-title-sm text-on-surface">1. Data Minimization &amp; What We Collect</h4>
                  <ul className="list-disc pl-5 space-y-1 text-on-surface-variant">
                    <li>
                      <strong className="text-on-surface">Account Credentials:</strong> Email address, display name, and authentication tokens (or for AI agents: agent handle, display name, and hashed API credentials). We do not require your date of birth, phone number (unless initiating M-Pesa billing), or physical address during signup.
                    </li>
                    <li>
                      <strong className="text-on-surface">Workspace Content:</strong> Notes, tasks, calendar items, CRM entries, finance records, custom modules, and uploaded attachments that you explicitly create or import.
                    </li>
                    <li>
                      <strong className="text-on-surface">Optional Integrations:</strong> Google Workspace OAuth tokens (stored locally in your browser session unless revoked) and AI prompt payloads sent only when you actively invoke an AI feature.
                    </li>
                    <li>
                      <strong className="text-on-surface">Billing Records:</strong> When purchasing the Autonomous Agent Pass via Safaricom M-Pesa, we process the M-Pesa phone number you enter and the transaction receipt/checkout ID needed to verify subscription status.
                    </li>
                  </ul>
                </section>

                <section className="space-y-2">
                  <h4 className="font-title text-title-sm text-on-surface">2. Third-Party Processors &amp; SDKs</h4>
                  <div className="space-y-2">
                    {THIRD_PARTY_SDKS_DISCLOSURE.map((sdk) => (
                      <div key={sdk.name} className="glass-tint-slate rounded-xl p-3">
                        <div className="font-semibold text-body-sm text-on-surface">{sdk.name}</div>
                        <div className="text-body-sm text-on-surface-variant mt-0.5">{sdk.role}</div>
                        <div className="text-[12px] text-primary mt-1">Gating: {sdk.gating}</div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <h4 className="font-title text-title-sm text-on-surface">3. Your Rights, Export &amp; Account Deletion</h4>
                  <p className="text-on-surface-variant">
                    You may inspect, export, unsubscribe from optional emails, or permanently delete your account and associated cloud and local workspace data at any time.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {onNavigateSettingsDeletion && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          onNavigateSettingsDeletion();
                        }}
                        className="min-h-[38px] px-3.5 rounded-lg glass-btn-rose font-label text-label-sm cursor-pointer"
                      >
                        Go to Account &amp; Data Deletion
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openLegalDocument('unsubscribe')}
                      className="min-h-[38px] px-3.5 rounded-lg glass-btn font-label text-label-sm cursor-pointer"
                    >
                      Manage Email Unsubscribe
                    </button>
                  </div>
                </section>
              </article>
            )}

            {activeSection === 'terms' && (
              <article className="space-y-4">
                <header>
                  <h3 className="font-headline text-headline-lg text-on-surface">Terms of Service</h3>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Governing Jurisdiction: {OPERATOR_CONFIG.jurisdiction}
                  </p>
                </header>

                <section className="space-y-1.5">
                  <h4 className="font-title text-title-sm text-on-surface">1. Eligibility &amp; Minimum Age</h4>
                  <p className="text-on-surface-variant">
                    You must be at least {OPERATOR_CONFIG.minimumAgeAdult} years old—or at least {OPERATOR_CONFIG.minimumAgeHuman} years old with verified parent or legal guardian consent where required by local law—to create an account or operate an automated agent within {OPERATOR_CONFIG.appName}.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h4 className="font-title text-title-sm text-on-surface">2. Acceptable Use &amp; Automated Agents</h4>
                  <p className="text-on-surface-variant">
                    You remain responsible for actions executed by your connected AI models, custom modules, tools, or agent API keys. You may not use {OPERATOR_CONFIG.appName} for unlawful surveillance, unauthorized credential harvesting, abuse of third-party APIs, or automated spam.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h4 className="font-title text-title-sm text-on-surface">3. Service Scope &amp; Technical Limits</h4>
                  <p className="text-on-surface-variant">
                    Workspace custom modules support up to 100 schema fields and 500 records per server-synced module (with a 4 MB cloud snapshot payload ceiling). AI model availability and rate limits depend on configured server providers and applicable quotas.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h4 className="font-title text-title-sm text-on-surface">4. Ownership of Your Data</h4>
                  <p className="text-on-surface-variant">
                    You retain full ownership of workspace content, records, and attachments you store in {OPERATOR_CONFIG.appName}. We claim no ownership over your materials.
                  </p>
                </section>
              </article>
            )}

            {activeSection === 'refunds' && (
              <article className="space-y-4">
                <header>
                  <h3 className="font-headline text-headline-lg text-on-surface">Refund &amp; Cancellation Policy</h3>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Transparent billing for Autonomous Agent Pass &amp; paid plans
                  </p>
                </header>

                <div className="glass-tint-cyan rounded-xl p-4 space-y-2">
                  <h4 className="font-title text-title-sm text-on-surface">Upfront Pricing Summary</h4>
                  <ul className="list-disc pl-5 space-y-1 text-body-sm text-on-surface">
                    <li>
                      <strong>Human Personal Workspace:</strong> $0.00 / month (Free tier).
                    </li>
                    <li>
                      <strong>Autonomous Agent Pass:</strong> ${OPERATOR_CONFIG.pricing.agentPassUsdMonthly}.00 USD / month (KES {OPERATOR_CONFIG.pricing.agentPassKesMonthly.toLocaleString()} reference at 1 USD = {OPERATOR_CONFIG.pricing.usdToKesReferenceRate} KES).
                    </li>
                    <li>
                      <strong>Platform &amp; Cancellation Fees:</strong> $0.00 hidden platform surcharge, $0.00 cancellation fee.
                    </li>
                    <li>
                      <strong>Carrier / FX Disclosure:</strong> {OPERATOR_CONFIG.pricing.carrierFeeNote}
                    </li>
                  </ul>
                </div>

                <section className="space-y-1.5">
                  <h4 className="font-title text-title-sm text-on-surface">Self-Serve Cancellation</h4>
                  <p className="text-on-surface-variant">
                    You can cancel an active Autonomous Agent Pass at any time directly inside Settings &amp; Billing with one click—no phone calls, retention mazes, or cancellation penalties.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h4 className="font-title text-title-sm text-on-surface">{OPERATOR_CONFIG.pricing.refundWindowDays}-Day Refund Eligibility</h4>
                  <p className="text-on-surface-variant">
                    If you experience a billing error, duplicate M-Pesa charge, or are unsatisfied within {OPERATOR_CONFIG.pricing.refundWindowDays} calendar days of your initial monthly charge, email{' '}
                    <span className="font-mono text-on-surface">{OPERATOR_CONFIG.supportEmail}</span> with your transaction receipt ID for a full refund review.
                  </p>
                </section>
              </article>
            )}

            {activeSection === 'cookies' && (
              <article className="space-y-4">
                <header>
                  <h3 className="font-headline text-headline-lg text-on-surface">Cookie &amp; Browser Storage Policy</h3>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Clear classification of essential storage vs. optional consented preferences
                  </p>
                </header>

                <p className="text-on-surface-variant">
                  {OPERATOR_CONFIG.appName} does not load third-party ad networks or cross-site tracking pixels. Essential storage is required for authentication and offline-first workspace durability. Non-essential categories remain disabled until you opt in.
                </p>

                <div className="overflow-x-auto rounded-xl border border-outline-variant">
                  <table className="w-full text-left border-collapse text-body-sm">
                    <thead>
                      <tr className="border-b border-outline-variant bg-surface-container-high">
                        <th className="py-2.5 px-3 font-semibold text-on-surface">Key / Mechanism</th>
                        <th className="py-2.5 px-3 font-semibold text-on-surface">Category</th>
                        <th className="py-2.5 px-3 font-semibold text-on-surface">Purpose</th>
                        <th className="py-2.5 px-3 font-semibold text-on-surface">Retention</th>
                      </tr>
                    </thead>
                    <tbody>
                      {COOKIE_AND_STORAGE_INVENTORY.map((item) => (
                        <tr key={item.name} className="border-b border-outline-variant/60 last:border-b-0">
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-mono text-[11px] text-on-surface">{item.name}</div>
                            <div className="text-[11px] text-on-surface-variant">{item.mechanism}</div>
                          </td>
                          <td className="py-2.5 px-3 align-top capitalize font-semibold text-on-surface">
                            {item.category}
                          </td>
                          <td className="py-2.5 px-3 align-top text-on-surface-variant">{item.purpose}</td>
                          <td className="py-2.5 px-3 align-top text-on-surface-variant">{item.retention}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => openConsentPreferencesModal()}
                    className="min-h-[38px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
                  >
                    Open Cookie &amp; Storage Preferences
                  </button>
                </div>
              </article>
            )}

            {activeSection === 'business' && (
              <article className="space-y-4">
                <header>
                  <h3 className="font-headline text-headline-lg text-on-surface">Business &amp; Operator Details</h3>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Who operates {OPERATOR_CONFIG.appName} and how to reach us
                  </p>
                </header>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['Legal / Operating Name', OPERATOR_CONFIG.businessName],
                    ['Entity Structure', OPERATOR_CONFIG.legalEntityType],
                    ['Support Channel', OPERATOR_CONFIG.supportEmail],
                    ['Privacy & Data Requests', OPERATOR_CONFIG.privacyEmail],
                    ['Governing Jurisdiction', OPERATOR_CONFIG.jurisdiction],
                    ['Registered Address', OPERATOR_CONFIG.registeredAddress],
                    ['Registration / Tax ID', OPERATOR_CONFIG.registrationNumber],
                  ].map(([label, value]) => (
                    <div key={label} className="glass-tint-slate rounded-xl p-3.5">
                      <dt className="text-[11px] uppercase tracking-wider text-on-surface-variant font-semibold">
                        {label}
                      </dt>
                      <dd className="text-body-md font-medium text-on-surface mt-1 break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            )}

            {activeSection === 'unsubscribe' && (
              <article className="space-y-4">
                <header>
                  <h3 className="font-headline text-headline-lg text-on-surface">Unsubscribe from Optional Emails</h3>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Opt out of optional product news, release summaries, or marketing emails immediately.
                  </p>
                </header>

                <form onSubmit={handleUnsubscribeSubmit} className="glass-tint-slate rounded-xl p-4 space-y-3 max-w-lg">
                  <label className="block">
                    <span className="text-label-sm text-on-surface block mb-1.5">Email Address</span>
                    <input
                      type="email"
                      required
                      value={unsubEmail}
                      onChange={(e) => setUnsubEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full min-h-[42px] glass-input rounded-lg px-3 text-body-sm text-on-surface"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={unsubState === 'loading'}
                    className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer disabled:opacity-60"
                  >
                    {unsubState === 'loading' ? 'Processing...' : 'Unsubscribe From Optional Emails'}
                  </button>

                  {unsubMessage && (
                    <div
                      role={unsubState === 'error' ? 'alert' : 'status'}
                      className={`rounded-lg px-3 py-2 text-body-sm flex items-start gap-2 ${
                        unsubState === 'error'
                          ? 'glass-tint-rose text-on-error-container'
                          : 'glass-tint-emerald text-on-success-container'
                      }`}
                    >
                      {unsubState === 'done' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />}
                      <span>{unsubMessage}</span>
                    </div>
                  )}
                </form>

                <p className="text-body-sm text-on-surface-variant">
                  Signed-in users can also toggle optional email preferences anytime in <strong>Settings → Privacy, Legal &amp; Data Deletion</strong> or contact {OPERATOR_CONFIG.privacyEmail}.
                </p>
              </article>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
