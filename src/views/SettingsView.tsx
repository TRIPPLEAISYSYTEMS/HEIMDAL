import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bug,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Code2,
  Download,
  ExternalLink,
  GitBranch,
  LogIn,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  SunMoon,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { useSectionNav } from '../context/SectionNavContext';
import { DEFAULT_AGENT_SETTINGS, type AgentProviderId } from '../lib/agentProviders';
import { parseFullHeimdalBackupJson } from '../lib/v2CloudSync';
import {
  configureOllamaEndpoint,
  fetchAiCatalog,
  fetchCommunicationPrefsClient,
  refreshAiCatalog,
  testAiProvider,
  toggleAiProvider,
  updateCommunicationPrefsClient,
} from '../lib/ai/aiApiClient';
import type { ProviderCatalogEntry } from '../lib/ai/aiTypes';
import {
  AI_PERMISSION_LEVELS,
  AIPermissionLevel,
  AgentId,
  CurrencyCode,
} from '../types/neuralTrack';
import { ProviderConnectionsPanel } from '../components/intelligence/ProviderConnectionsPanel';
import { ConfirmDialogModal } from '../components/ui/UiPrimitives';
import { openConsentPreferencesModal } from '../lib/consentManager';
import { openLegalDocument } from './LegalDocsView';
import { OPERATOR_CONFIG } from '../config/legalConfig';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { SecurityDocsPanel } from '../components/SecurityDocsPanel';
import { openReleaseNotesModal } from '../components/ReleaseNotesModal';
import { APP_RELEASE_VERSION } from '../data/releaseNotes';
import {
  HEIMDAL_ACTIONS_APK_URL,
  HEIMDAL_APK_VERSION,
  HEIMDAL_GITHUB_PAGES_URL,
  HEIMDAL_RELEASES_URL,
  isHeimdalAndroidApp,
} from '../lib/androidBridge';
import { openSentryFeedbackForm } from '../instrument';

const COMMON_TIMEZONES = [
  'Africa/Nairobi',
  'UTC',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Dubai',
  'Asia/Singapore',
];

const AGENT_OPTIONS: { id: AgentId; label: string }[] = [
  { id: 'executive', label: 'Executive / General Assistant' },
  { id: 'business-intelligence', label: 'Business Intelligence Agent' },
  { id: 'research', label: 'Research & Synthesis Agent' },
  { id: 'academic', label: 'Academic / Study Agent' },
  { id: 'finance', label: 'Financial Intelligence Agent (Read-Only)' },
  { id: 'wellness', label: 'Wellness & Fitness Agent' },
  { id: 'crm-client', label: 'CRM & Client Ops Agent' },
];

export const SettingsView: React.FC = () => {
  const {
    data,
    tutorialStepIndex,
    startTutorial,
    resetTutorial,
    updatePreferences,
    setTheme,
    setAIPermissionLevel,
    resolveSyncConflict,
    clearCompletedSyncOps,
    exportAllV2Json,
    importAllV2Data,
    v2SyncHealth,
    forceSyncV2Now,
  } = useHeimdalV2();
  const {
    state,
    pushToast,
    resetWorkspace,
    setSettingsOpen,
    importWorkspacePayload,
    v1SyncHealth,
    forceSyncV1Now,
  } = useWorkspace();
  const {
    user,
    emailVerified,
    guestMode,
    supabaseConfigured,
    signOutUser,
    exitGuestMode,
    deleteUserAccount,
  } = useAuth();
  const apiBaseUrl = state.settings.agent?.apiBaseUrl ?? DEFAULT_AGENT_SETTINGS.apiBaseUrl;

  const { subTabs, setSubTab } = useSectionNav();
  const activeTab = subTabs.settings;
  const setActiveTab = useCallback(
    (next: 'general' | 'ai' | 'weights' | 'sync' | 'audit' | 'privacy') =>
      setSubTab('settings', next),
    [setSubTab]
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [marketingEmails, setMarketingEmails] = useState(false);
  const [productUpdates, setProductUpdates] = useState(false);
  const [commPrefsLoaded, setCommPrefsLoaded] = useState(false);
  const [savingCommPrefs, setSavingCommPrefs] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [catalogProviders, setCatalogProviders] = useState<ProviderCatalogEntry[]>([]);
  const [testingProviderId, setTestingProviderId] = useState<AgentProviderId | null>(null);
  const [refreshingProviderId, setRefreshingProviderId] = useState<AgentProviderId | 'all' | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(deleteDialogRef, deleteModalOpen, {
    onEscape: () => {
      if (!deletingAccount) setDeleteModalOpen(false);
    },
  });

  const loadAiCatalog = useCallback(async () => {
    if (guestMode || !user) return;
    try {
      const res = await fetchAiCatalog(apiBaseUrl);
      setCatalogProviders(res.providers);
    } catch {
      // Catalog unavailable in offline/guest mode
    }
  }, [apiBaseUrl, guestMode, user]);

  useEffect(() => {
    if (activeTab === 'ai') {
      void loadAiCatalog();
    }
  }, [activeTab, loadAiCatalog]);

  useEffect(() => {
    const handleTabEvent = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (
        detail === 'general' ||
        detail === 'ai' ||
        detail === 'weights' ||
        detail === 'sync' ||
        detail === 'audit' ||
        detail === 'privacy'
      ) {
        setActiveTab(detail);
      }
    };
    window.addEventListener('heimdal:open-settings-tab', handleTabEvent);
    return () => window.removeEventListener('heimdal:open-settings-tab', handleTabEvent);
  }, []);

  useEffect(() => {
    if (activeTab !== 'privacy' || !user || commPrefsLoaded) return;
    let active = true;
    void fetchCommunicationPrefsClient(apiBaseUrl)
      .then((res) => {
        if (!active) return;
        setMarketingEmails(res.preferences.marketingEmails);
        setProductUpdates(res.preferences.productUpdates);
        setCommPrefsLoaded(true);
      })
      .catch(() => {
        if (active) setCommPrefsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [activeTab, apiBaseUrl, commPrefsLoaded, user]);

  const prefs = data.preferences;
  const unresolvedConflicts = data.syncConflicts.filter((c) => !c.resolved);
  const pendingOps = data.syncQueue.filter((q) => q.status === 'pending');

  const handleExportAll = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      v1Workspace: state,
      v2Data: JSON.parse(exportAllV2Json()),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heimdal-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported full workspace backup JSON.', 'success');
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parseFullHeimdalBackupJson(raw);
      if (parsed.v1Payload) {
        importWorkspacePayload(parsed.v1Payload);
      }
      if (parsed.v2Data) {
        importAllV2Data(parsed.v2Data);
      }
      pushToast('Restored workspace backup from JSON file.', 'success');
      if (user && emailVerified && supabaseConfigured) {
        setSyncingNow(true);
        await Promise.all([forceSyncV1Now(), forceSyncV2Now()]);
        setSyncingNow(false);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to import backup JSON.', 'warning');
    }
  };

  const handleForceCloudSync = async () => {
    if (!user || !emailVerified || !supabaseConfigured) {
      pushToast('Sign in with a verified account to sync to Supabase.', 'warning');
      return;
    }
    setSyncingNow(true);
    const [ok1, ok2] = await Promise.all([forceSyncV1Now(), forceSyncV2Now()]);
    setSyncingNow(false);
    if (ok1 && ok2) {
      pushToast('All V1 & V2 workspace data synced to Supabase.', 'success');
    } else {
      pushToast(
        'Cloud sync reported an error — check Sync & Conflicts tab for details.',
        'warning'
      );
    }
  };

  return (
    <main className="flex-1 min-w-0 p-4 lg:p-gutter-xl flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            Settings, Governance &amp; Security
          </h1>
          <p className="text-body-sm text-on-surface-variant mt-0.5">
            Theme preferences, AI permission boundaries, scoring weights, offline sync queue, and full backup export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="px-3 py-2 rounded-lg glass-btn font-label text-label-sm text-on-surface cursor-pointer"
          >
            Provider &amp; Focus Targets Modal
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportBackupFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="px-3 py-2 rounded-lg glass-btn-emerald font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Restore JSON Backup</span>
          </button>
          <button
            type="button"
            onClick={handleExportAll}
            className="px-3 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON Backup</span>
          </button>
        </div>
      </header>

      {/* Tabs (mobile/tablet; desktop uses contextual section sidebar) */}
      <div className="flex lg:hidden flex-nowrap overflow-x-auto gap-1.5 border-b border-outline-variant pb-3 -mx-1 px-1" role="tablist" aria-label="Settings sections">
        {(
          [
            { id: 'general', label: 'Preferences' },
            { id: 'ai', label: 'AI & Providers' },
            { id: 'weights', label: 'Priority Weights' },
            { id: 'sync', label: `Sync (${unresolvedConflicts.length + pendingOps.length})` },
            { id: 'audit', label: `Audit (${data.auditLogs.length})` },
            { id: 'privacy', label: 'Privacy & Legal' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 touch-manipulation ${
              activeTab === tab.id ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <SunMoon className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">Appearance &amp; Localization</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`py-2.5 px-3 rounded-lg text-left flex flex-col gap-0.5 cursor-pointer ${
                  prefs.theme === 'light' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                <span className="font-label text-label-sm">Light Mode</span>
                <span className="text-[11px] opacity-80">Clean daylight surface</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`py-2.5 px-3 rounded-lg text-left flex flex-col gap-0.5 cursor-pointer ${
                  prefs.theme === 'dark' ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                <span className="font-label text-label-sm">Dark Mode</span>
                <span className="text-[11px] opacity-80">Calm low-glare dark UI</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('god')}
                className={`py-2.5 px-3 rounded-lg text-left flex flex-col gap-0.5 cursor-pointer ${
                  prefs.theme === 'god' ? 'glass-btn-amber text-warning' : 'glass-btn text-on-surface-variant'
                }`}
              >
                <span className="font-label text-label-sm">God Mode</span>
                <span className="text-[11px] opacity-80">Moving particles &amp; interactive cosmos</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-on-surface-variant">Timezone</span>
                <select
                  value={prefs.timezone}
                  onChange={(e) => updatePreferences({ timezone: e.target.value })}
                  className="glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface"
                >
                  {!COMMON_TIMEZONES.includes(prefs.timezone) && (
                    <option value={prefs.timezone}>{prefs.timezone}</option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-on-surface-variant">Primary Display Currency</span>
                <select
                  value={prefs.primaryCurrency}
                  onChange={(e) =>
                    updatePreferences({ primaryCurrency: e.target.value as CurrencyCode })
                  }
                  className="glass-input rounded-lg px-3 py-2 font-mono text-body-sm text-on-surface"
                >
                  {(['KES', 'USD', 'EUR', 'GBP', 'UGX', 'TZS'] as CurrencyCode[]).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-on-surface-variant">Working Hours Start</span>
                <input
                  type="time"
                  value={prefs.workingHoursStart}
                  onChange={(e) => updatePreferences({ workingHoursStart: e.target.value })}
                  className="glass-input rounded-lg px-3 py-2 font-mono text-body-sm text-on-surface"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-on-surface-variant">Working Hours End</span>
                <input
                  type="time"
                  value={prefs.workingHoursEnd}
                  onChange={(e) => updatePreferences({ workingHoursEnd: e.target.value })}
                  className="glass-input rounded-lg px-3 py-2 font-mono text-body-sm text-on-surface"
                />
              </label>
            </div>

            <label className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant cursor-pointer">
              <span className="text-body-sm text-on-surface">
                Auto-generate Daily Intelligence Briefings
              </span>
              <input
                type="checkbox"
                checked={prefs.autoBriefingsEnabled}
                onChange={(e) => updatePreferences({ autoBriefingsEnabled: e.target.checked })}
                className="w-4 h-4 accent-primary"
              />
            </label>
          </section>

          <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">Account, Sessions &amp; Danger Zone</h2>
            </div>

            <div className="glass-tint-slate rounded-lg p-3 text-body-sm flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-on-surface font-medium flex items-center gap-2">
                  {user && emailVerified && supabaseConfigured ? (
                    <Cloud className="w-4 h-4 text-success shrink-0" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-warning shrink-0" />
                  )}
                  <span>
                    {user ? `Signed in as ${user.email ?? user.uid}` : 'Local Offline / Guest Session'}
                  </span>
                </p>
                {user && emailVerified && supabaseConfigured && (
                  <button
                    type="button"
                    disabled={syncingNow}
                    onClick={handleForceCloudSync}
                    className="px-2.5 py-1 rounded-md glass-btn-cyan text-xs font-label inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                    <span>{syncingNow ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                )}
              </div>

              {!supabaseConfigured ? (
                <p className="text-xs text-warning leading-relaxed">
                  Cloud sync is disabled on this build because <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                  <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> are not set. Data stays in this browser only — set those variables in Secrets or use Export/Restore JSON Backup when switching domains.
                </p>
              ) : !user ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-xs text-warning leading-relaxed">
                    Guest mode stores data in this browser only. Sign in to sync V1 &amp; V2 data across deployments.
                  </p>
                  <button
                    type="button"
                    onClick={exitGuestMode}
                    className="px-3 py-1.5 rounded-lg glass-btn-primary text-xs font-label inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In for Cloud Sync</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="rounded-md bg-surface-container/60 px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-on-surface-variant">Core Workspace (V1):</span>
                    <span
                      className={`font-mono ${
                        v1SyncHealth.status === 'synced'
                          ? 'text-success'
                          : v1SyncHealth.status === 'error'
                          ? 'text-error'
                          : 'text-warning'
                      }`}
                    >
                      {v1SyncHealth.status}
                    </span>
                  </div>
                  <div className="rounded-md bg-surface-container/60 px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-on-surface-variant">Fitness, CRM &amp; V2:</span>
                    <span
                      className={`font-mono ${
                        v2SyncHealth.status === 'synced'
                          ? 'text-success'
                          : v2SyncHealth.status === 'error'
                          ? 'text-error'
                          : 'text-warning'
                      }`}
                    >
                      {v2SyncHealth.status}
                    </span>
                  </div>
                </div>
              )}

              {(v1SyncHealth.errorMessage || v2SyncHealth.errorMessage) && (
                <p className="text-xs text-warning leading-relaxed">
                  {v1SyncHealth.errorMessage || v2SyncHealth.errorMessage}
                </p>
              )}

              <p className="text-xs text-on-surface-variant mt-0.5">
                AI keys, provider secrets, and webhook tokens remain strictly server-side in environment variables.
              </p>
            </div>

            {user && (
              <button
                type="button"
                onClick={signOutUser}
                className="px-3 py-2 rounded-lg glass-btn text-on-surface font-label text-label-sm w-fit cursor-pointer"
              >
                Revoke Local Session &amp; Sign Out
              </button>
            )}

            <div className="pt-3 border-t border-outline-variant flex flex-col gap-2">
              <span className="text-xs font-label uppercase text-on-surface-variant">
                Repository &amp; Developer Environment
              </span>
              <div className="flex flex-wrap gap-2">
                <a
                  href="https://github.com/TRIPPLEAISYSYTEMS/HEIMDAL"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-2 text-primary"
                >
                  <GitBranch className="w-4 h-4 shrink-0" />
                  <span>Open GitHub Repository</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
                </a>
                <a
                  href="https://ai.studio/apps/e88856ed-cdd2-4ea4-a52f-7d6cd7572bcb"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg glass-btn-emerald font-label text-label-sm inline-flex items-center gap-2 text-success"
                >
                  <Code2 className="w-4 h-4 shrink-0" />
                  <span>Open AI Studio Dev Environment</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
                </a>
              </div>
            </div>

            <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-title text-title-sm text-on-surface flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-primary shrink-0" />
                  <span>Interactive Feature Guide &amp; Tutorial</span>
                </p>
                <p className="text-xs text-on-surface-variant">
                  {prefs.tutorialCompleted
                    ? 'Completed — replay the 14-step tour across all core modules anytime.'
                    : tutorialStepIndex > 0
                    ? `In progress at Step ${tutorialStepIndex} of 14.`
                    : 'Guided walkthrough covering Focus Lock, AI Intelligence, CRM, Finance, Study Hub, and Automations.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => startTutorial(tutorialStepIndex || 0)}
                  className="px-3 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{tutorialStepIndex > 0 ? 'Resume Guide' : 'Open Guide'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetTutorial();
                    pushToast('Interactive tutorial restarted from Welcome Overview.', 'primary');
                  }}
                  className="px-3 py-2 rounded-lg glass-btn font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Restart Tour
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-title text-title-sm text-on-surface flex items-center gap-1.5">
                  <Bug className="w-4 h-4 text-primary shrink-0" />
                  <span>Report a Bug or Send Feedback</span>
                </p>
                <p className="text-xs text-on-surface-variant">
                  Opens a private feedback form with no personal data attached by default.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const opened = await openSentryFeedbackForm();
                  if (!opened) {
                    pushToast(
                      `Bug form unavailable right now. Email ${OPERATOR_CONFIG.supportEmail} instead.`,
                      'warning'
                    );
                  }
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 touch-manipulation"
              >
                <Bug className="w-3.5 h-3.5" />
                <span>Report a Bug</span>
              </button>
            </div>

            <div className="mt-auto pt-3 border-t border-outline-variant flex items-center justify-between gap-3">
              <div>
                <p className="font-title text-title-sm text-on-surface">Reset V1 Workspace Defaults</p>
                <p className="text-xs text-on-surface-variant">
                  Restores initial workspace configuration after confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="px-3 py-2 rounded-lg glass-btn-rose font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>
            </div>
          </section>

          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3 md:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-lg glass-tint-cyan text-primary shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-title text-title-sm text-on-surface">
                      Android Standalone APK (v{HEIMDAL_APK_VERSION})
                    </h2>
                    {isHeimdalAndroidApp() ? (
                      <span className="px-2 py-0.5 rounded text-[11px] font-label glass-tint-emerald text-emerald-300 border border-emerald-400/30">
                        Running Native APK
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[11px] font-label glass-tint-cyan text-primary border border-primary/30">
                        Loads Live from GitHub Pages
                      </span>
                    )}
                  </div>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Connects directly to{' '}
                    <span className="font-mono text-xs text-on-surface">
                      {HEIMDAL_GITHUB_PAGES_URL}
                    </span>{' '}
                    so updates go live automatically—with 3 native home-screen widgets (Focus Lock, Quick Actions, Priority Tasks), share-sheet capture, app shortcuts, OAuth-safe Custom Tabs, and native alarm notifications.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={HEIMDAL_ACTIONS_APK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Build / Download APK</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
                <a
                  href={HEIMDAL_RELEASES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-lg glass-btn font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>Releases</span>
                  <ExternalLink className="w-3 h-3 opacity-75" />
                </a>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'ai' && (
        <div className="flex flex-col gap-4">
          <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                <h2 className="font-title text-title-sm text-on-surface">
                  AI Execution Permission Level
                </h2>
              </div>
              <label className="flex items-center gap-2 text-body-sm">
                <span className="text-on-surface-variant">Default Agent:</span>
                <select
                  value={prefs.defaultAgentId}
                  onChange={(e) => updatePreferences({ defaultAgentId: e.target.value as AgentId })}
                  className="glass-input rounded-lg px-2.5 py-1.5 text-body-sm text-on-surface"
                >
                  {AGENT_OPTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {([1, 2, 3, 4] as AIPermissionLevel[]).map((level) => {
                const info = AI_PERMISSION_LEVELS[level];
                const active = prefs.aiPermissionLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => {
                      setAIPermissionLevel(level);
                      pushToast(`AI Permission set to ${info.label}`, 'primary');
                    }}
                    className={`p-3.5 rounded-xl text-left flex flex-col gap-1 cursor-pointer transition-colors ${
                      active ? 'glass-tint-cyan border border-primary/50' : 'glass-panel hover:border-outline'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-title text-title-sm text-on-surface">{info.label}</span>
                      {active && <Check className="w-4 h-4 text-primary" />}
                    </div>
                    <p className="text-body-sm text-on-surface-variant">{info.description}</p>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-on-surface-variant">
              Consequential operations (financial advice outputs, deleting records, external webhooks/emails) always require explicit user confirmation regardless of permission tier.
            </p>
          </section>

          <ProviderConnectionsPanel
            providers={catalogProviders}
            testingProviderId={testingProviderId}
            refreshingProviderId={refreshingProviderId}
            onTestProvider={async (pid, mid) => {
              setTestingProviderId(pid);
              try {
                const res = await testAiProvider(pid, mid, apiBaseUrl);
                pushToast(res.message, res.ok ? 'success' : 'warning');
                await loadAiCatalog();
              } catch (err) {
                pushToast(
                  err instanceof Error ? err.message : 'Unable to test provider.',
                  'warning'
                );
              } finally {
                setTestingProviderId(null);
              }
            }}
            onToggleProvider={async (pid, enabled) => {
              const res = await toggleAiProvider(pid, enabled, apiBaseUrl);
              setCatalogProviders(res.catalog.providers);
            }}
            onRefreshCatalog={async (pid) => {
              setRefreshingProviderId(pid ?? 'all');
              try {
                const res = await refreshAiCatalog(pid, apiBaseUrl);
                setCatalogProviders(res.catalog.providers);
              } finally {
                setRefreshingProviderId(null);
              }
            }}
            onConfigureOllama={async (baseUrl) => {
              const res = await configureOllamaEndpoint(baseUrl, apiBaseUrl);
              setCatalogProviders(res.catalog.providers);
              pushToast(
                res.testResult?.message || 'Updated Ollama endpoint.',
                res.testResult?.ok ? 'success' : 'warning'
              );
            }}
          />
        </div>
      )}

      {activeTab === 'weights' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              <h2 className="font-title text-title-sm text-on-surface">Task Priority Matrix Weights</h2>
            </div>
            {(
              Object.entries(prefs.priorityWeights) as [
                keyof typeof prefs.priorityWeights,
                number,
              ][]
            ).map(([key, val]) => (
              <label key={key} className="flex items-center justify-between gap-3 text-body-sm">
                <span className="capitalize text-on-surface">{key.replace(/([A-Z])/g, ' $1')}</span>
                <div className="flex items-center gap-2 w-48">
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.05}
                    value={val}
                    onChange={(e) =>
                      updatePreferences({
                        priorityWeights: {
                          ...prefs.priorityWeights,
                          [key]: Number(e.target.value),
                        },
                      })
                    }
                    className="flex-1 accent-primary"
                  />
                  <span className="font-mono text-xs w-10 text-right tabular-nums">
                    {val.toFixed(2)}
                  </span>
                </div>
              </label>
            ))}
          </section>

          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-success" />
              <h2 className="font-title text-title-sm text-on-surface">
                Opportunity 9-Factor Weights
              </h2>
            </div>
            {(
              Object.entries(prefs.ideaEvaluationWeights) as [
                keyof typeof prefs.ideaEvaluationWeights,
                number,
              ][]
            ).map(([key, val]) => (
              <label key={key} className="flex items-center justify-between gap-3 text-body-sm">
                <span className="capitalize text-on-surface">{key.replace(/([A-Z])/g, ' $1')}</span>
                <div className="flex items-center gap-2 w-48">
                  <input
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.02}
                    value={val}
                    onChange={(e) =>
                      updatePreferences({
                        ideaEvaluationWeights: {
                          ...prefs.ideaEvaluationWeights,
                          [key]: Number(e.target.value),
                        },
                      })
                    }
                    className="flex-1 accent-success"
                  />
                  <span className="font-mono text-xs w-10 text-right tabular-nums">
                    {val.toFixed(2)}
                  </span>
                </div>
              </label>
            ))}
          </section>
        </div>
      )}

      {activeTab === 'sync' && (
        <div className="flex flex-col gap-4">
          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-title text-title-sm text-on-surface flex items-center gap-2">
                <Cloud className="w-4 h-4 text-primary" />
                <span>Supabase Cloud Persistence Diagnostics</span>
              </h2>
              {user && emailVerified && supabaseConfigured && (
                <button
                  type="button"
                  disabled={syncingNow}
                  onClick={handleForceCloudSync}
                  className="px-3 py-1.5 rounded-lg glass-btn-cyan text-xs font-label inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                  <span>{syncingNow ? 'Syncing All Data...' : 'Sync V1 & V2 to Cloud Now'}</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="glass-tint-slate rounded-lg p-3 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-label text-on-surface">V1 Workspace Table (`workspaces`)</span>
                  {v1SyncHealth.status === 'synced' ? (
                    <CheckCircle2 className="w-4 h-4 text-success" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-warning" />
                  )}
                </div>
                <span className="font-mono text-on-surface-variant">
                  Status: {v1SyncHealth.status}
                  {v1SyncHealth.lastSyncedAt
                    ? ` · ${new Date(v1SyncHealth.lastSyncedAt).toLocaleTimeString()}`
                    : ''}
                </span>
                {v1SyncHealth.errorMessage && (
                  <span className="text-warning">{v1SyncHealth.errorMessage}</span>
                )}
              </div>
              <div className="glass-tint-slate rounded-lg p-3 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-label text-on-surface">
                    V2 Snapshot (`heimdal_v2_snapshots`)
                  </span>
                  {v2SyncHealth.status === 'synced' ? (
                    <CheckCircle2 className="w-4 h-4 text-success" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-warning" />
                  )}
                </div>
                <span className="font-mono text-on-surface-variant">
                  Status: {v2SyncHealth.status}
                  {v2SyncHealth.source ? ` (${v2SyncHealth.source})` : ''}
                  {v2SyncHealth.lastSyncedAt
                    ? ` · ${new Date(v2SyncHealth.lastSyncedAt).toLocaleTimeString()}`
                    : ''}
                </span>
                {v2SyncHealth.errorMessage && (
                  <span className="text-warning">{v2SyncHealth.errorMessage}</span>
                )}
              </div>
            </div>
          </section>

          {unresolvedConflicts.length > 0 && (
            <section className="glass-tint-amber rounded-xl p-4 flex flex-col gap-3">
              <h2 className="font-title text-title-sm text-on-surface">
                Sync Conflicts Requiring Comparison ({unresolvedConflicts.length})
              </h2>
              {unresolvedConflicts.map((c) => (
                <div key={c.id} className="glass-panel rounded-lg p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span>
                      {c.entityType} · {c.entityId}
                    </span>
                    <span>{new Date(c.localUpdatedAt).toLocaleString()}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded bg-surface-container">
                      <strong className="block mb-1">Local Snapshot</strong>
                      <pre className="overflow-x-auto whitespace-pre-wrap">{c.localSummary}</pre>
                    </div>
                    <div className="p-2 rounded bg-surface-container">
                      <strong className="block mb-1">Remote Snapshot</strong>
                      <pre className="overflow-x-auto whitespace-pre-wrap">{c.remoteSummary}</pre>
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => resolveSyncConflict(c.id, 'local')}
                      className="px-3 py-1 rounded glass-btn-cyan text-xs cursor-pointer"
                    >
                      Keep Local
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveSyncConflict(c.id, 'remote')}
                      className="px-3 py-1 rounded glass-btn text-xs cursor-pointer"
                    >
                      Accept Remote
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-sm text-on-surface flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-primary" />
                <span>Offline Operation Queue ({data.syncQueue.length})</span>
              </h2>
              <button
                type="button"
                onClick={clearCompletedSyncOps}
                className="px-2.5 py-1 rounded-lg glass-btn text-xs text-on-surface-variant inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Synced</span>
              </button>
            </div>
            {data.syncQueue.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">
                No queued mutations recorded in this session.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant text-on-surface-variant">
                      <th className="py-2 pr-3">Entity</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.syncQueue.slice(0, 25).map((op) => (
                      <tr key={op.operationId} className="border-b border-outline-variant/50">
                        <td className="py-1.5 pr-3 font-mono">{op.entityType}</td>
                        <td className="py-1.5 pr-3">{op.action}</td>
                        <td className="py-1.5 pr-3 font-mono">{op.status}</td>
                        <td className="py-1.5 font-mono text-on-surface-variant">
                          {new Date(op.timestamp).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'audit' && (
        <section className="glass-panel rounded-xl p-4 flex flex-col gap-3">
          <h2 className="font-title text-title-sm text-on-surface">
            Tool Execution &amp; Permission Audit Log
          </h2>
          {data.auditLogs.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">No audit events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-variant text-on-surface-variant">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {data.auditLogs.slice(0, 40).map((log) => (
                    <tr key={log.id} className="border-b border-outline-variant/50">
                      <td className="py-1.5 pr-3 font-mono whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-1.5 pr-3">{log.actor}</td>
                      <td className="py-1.5 pr-3 font-mono">{log.action}</td>
                      <td className="py-1.5 pr-3 truncate max-w-[200px]">{log.detail}</td>
                      <td className="py-1.5 pr-3 font-mono">L{log.permissionLevel ?? '-'}</td>
                      <td className="py-1.5 font-mono">{log.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'privacy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 className="font-title text-title-sm text-on-surface">
                Legal Policies, Operator Identity &amp; Cookie Consent
              </h2>
            </div>
            <p className="text-body-sm text-on-surface-variant">
              Review Heimdal policies, inspect the operator identity record ({OPERATOR_CONFIG.businessName}), or update your browser cookie and storage consent preferences anytime.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openLegalDocument('privacy')}
                className="px-3 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('terms')}
                className="px-3 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('refunds')}
                className="px-3 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Refund &amp; Cancellation Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('cookies')}
                className="px-3 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Cookie &amp; Storage Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('business')}
                className="px-3 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Business Details
              </button>
            </div>
            <div className="pt-2 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-on-surface-variant">
                Optional browser storage &amp; client diagnostics are off until you opt in.
              </span>
              <button
                type="button"
                onClick={() => openReleaseNotesModal('updates')}
                className="px-3 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Release Notes (v{APP_RELEASE_VERSION})
              </button>
              <button
                type="button"
                onClick={() => openConsentPreferencesModal()}
                className="px-3 py-2 rounded-lg glass-btn-cyan text-xs font-label cursor-pointer"
              >
                Manage Cookie Preferences
              </button>
            </div>
          </section>

          <section className="glass-panel rounded-xl p-4 flex flex-col gap-4">
            <h2 className="font-title text-title-sm text-on-surface">
              Email Communications &amp; Unsubscribe
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Optional marketing and product release emails are opt-in only and disabled by default. Essential account verification emails are always delivered when you trigger them.
            </p>
            <div className="flex flex-col gap-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <span className="text-body-sm text-on-surface">
                  Product release notes &amp; feature announcements
                </span>
                <input
                  type="checkbox"
                  checked={productUpdates}
                  disabled={savingCommPrefs || !user}
                  onChange={async (e) => {
                    const nextVal = e.target.checked;
                    setProductUpdates(nextVal);
                    setSavingCommPrefs(true);
                    try {
                      await updateCommunicationPrefsClient(
                        { productUpdates: nextVal },
                        apiBaseUrl
                      );
                      pushToast('Email preference updated.', 'success');
                    } catch {
                      pushToast('Could not save communication preference.', 'warning');
                    } finally {
                      setSavingCommPrefs(false);
                    }
                  }}
                  className="w-4 h-4 accent-primary mt-0.5 shrink-0"
                />
              </label>
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <span className="text-body-sm text-on-surface">
                  Optional tips, guides &amp; promotional emails
                </span>
                <input
                  type="checkbox"
                  checked={marketingEmails}
                  disabled={savingCommPrefs || !user}
                  onChange={async (e) => {
                    const nextVal = e.target.checked;
                    setMarketingEmails(nextVal);
                    setSavingCommPrefs(true);
                    try {
                      await updateCommunicationPrefsClient(
                        { marketingEmails: nextVal },
                        apiBaseUrl
                      );
                      pushToast('Marketing opt-in preference updated.', 'success');
                    } catch {
                      pushToast('Could not save communication preference.', 'warning');
                    } finally {
                      setSavingCommPrefs(false);
                    }
                  }}
                  className="w-4 h-4 accent-primary mt-0.5 shrink-0"
                />
              </label>
            </div>
            <div className="pt-2 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => openLegalDocument('unsubscribe')}
                className="text-xs text-primary underline cursor-pointer"
              >
                Open Public Email Unsubscribe Page
              </button>
              {user && (
                <button
                  type="button"
                  disabled={savingCommPrefs}
                  onClick={async () => {
                    setSavingCommPrefs(true);
                    try {
                      await updateCommunicationPrefsClient(
                        { marketingEmails: false, productUpdates: false },
                        apiBaseUrl
                      );
                      setMarketingEmails(false);
                      setProductUpdates(false);
                      pushToast('Unsubscribed from all optional emails.', 'success');
                    } catch {
                      pushToast('Could not update unsubscribe status.', 'warning');
                    } finally {
                      setSavingCommPrefs(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
                >
                  Unsubscribe from All Optional Emails
                </button>
              )}
            </div>
          </section>

          <section className="lg:col-span-2 glass-tint-rose rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1 max-w-2xl">
              <h2 className="font-title text-title-sm text-on-surface">
                Danger Zone · Delete Account &amp; All Workspace Data
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Permanently erase your local workspace, IndexedDB cache, attachments, and cloud Supabase records. Export a JSON backup first if you want a personal copy.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText('');
                setDeleteModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl glass-btn-rose font-label text-label-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Delete Account &amp; Data</span>
            </button>
          </section>

          <div className="lg:col-span-2">
            <SecurityDocsPanel />
          </div>
        </div>
      )}

      <ConfirmDialogModal
        open={confirmResetOpen}
        title="Restore Default Workspace?"
        description="This resets the V1 workspace targets and sample units. Your V2 finance, CRM, notes, and learning records remain preserved unless cleared separately."
        confirmLabel="Confirm Reset"
        danger
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          resetWorkspace();
          setConfirmResetOpen(false);
          pushToast('Workspace defaults restored.', 'primary');
        }}
      />

      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-[72] bg-[#020614]/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
          onClick={() => {
            if (!deletingAccount) setDeleteModalOpen(false);
          }}
        >
          <div
            ref={deleteDialogRef}
            tabIndex={-1}
            className="w-full max-w-md glass-modal rounded-2xl p-5 flex flex-col gap-4 border border-error/40"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-account-modal-title" className="font-headline text-title-sm text-on-surface">
              Permanently Delete Account &amp; All Data?
            </h2>
            <p className="text-body-sm text-on-surface-variant leading-relaxed">
              This removes your cloud Supabase records, storage attachments, and browser storage. This action cannot be undone.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-label text-on-surface">
                Type <code className="font-mono text-error">DELETE</code> to confirm
              </span>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                disabled={deletingAccount}
                className="glass-input rounded-lg px-3 py-2 font-mono text-body-sm text-on-surface"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2 rounded-lg glass-btn text-xs font-label text-on-surface cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={async () => {
                  setDeletingAccount(true);
                  try {
                    const res = await deleteUserAccount();
                    setDeleteModalOpen(false);
                    if (res.ok) {
                      pushToast(res.message, 'primary');
                    } else {
                      pushToast(res.message, 'warning');
                    }
                  } finally {
                    setDeletingAccount(false);
                  }
                }}
                className="px-4 py-2 rounded-lg glass-btn-rose text-xs font-label cursor-pointer disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting All Data...' : 'Permanently Delete All Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
