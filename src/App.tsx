import React, { useEffect, useRef, useState } from 'react';
import { AlarmClock } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { HeimdalV2Provider, useHeimdalV2 } from './context/HeimdalV2Context';
import { GoogleWorkspaceProvider, useGoogleWorkspace } from './context/GoogleWorkspaceContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConstellationBackground } from './components/ConstellationBackground';
import { AuthGate } from './components/AuthGate';
import { OAuthPopupCallback } from './components/OAuthPopupCallback';
import { isOAuthPopupWindow } from './lib/googleWorkspaceAuth';
import { Sidebar } from './components/Sidebar';
import { MobileNavBar } from './components/MobileNavBar';
import { TopBar } from './components/TopBar';
import { ContextDrawer } from './components/ContextDrawer';
import { TunnelVisionModal } from './components/TunnelVisionModal';
import { SettingsModal } from './components/SettingsModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { WeeklyReviewModal } from './components/WeeklyReviewModal';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingTutorial } from './components/OnboardingTutorial';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { LegalDocsModal, LegalFooterStrip } from './views/LegalDocsView';
import { useFocusTrap } from './hooks/useFocusTrap';
import { CommandCenterView } from './views/CommandCenterView';
import { IntelligenceView } from './views/IntelligenceView';
import { ProductivityView } from './views/ProductivityView';
import { VenturesMetricsView } from './views/VenturesMetricsView';
import { ClientPipelineView } from './views/ClientPipelineView';
import { FinanceView } from './views/FinanceView';
import { AcademicUnitsView } from './views/AcademicUnitsView';
import { PersonalWellnessView } from './views/PersonalWellnessView';
import { KnowledgeView } from './views/KnowledgeView';
import { AutomationsView } from './views/AutomationsView';
import { AnalyticsView } from './views/AnalyticsView';
import { SettingsView } from './views/SettingsView';
import { WaitlistIncubatorView } from './views/WaitlistIncubatorView';
import { HistoryAchievementsView } from './views/HistoryAchievementsView';
import { DomainRoute, V2ModuleRoute } from './types/neuralTrack';
import { normalizeV2Route } from './lib/heimdalV2Helpers';
import {
  subscribeAndroidDeepLinks,
  syncWidgetSnapshotToAndroid,
  triggerNativeHaptic,
} from './lib/androidBridge';

const WorkspaceShell: React.FC = () => {
  const { state, setActiveRoute, toggleFocusLock, togglePriorityTask, toasts, pushToast } =
    useWorkspace();
  const { data: v2Data, setQuickCaptureOpen } = useHeimdalV2();
  const { ringingAlarms, snoozeAlarm, dismissAlarm } = useGoogleWorkspace();
  const {
    user,
    emailVerified,
    authReady,
    authLoading,
    authNotice,
    authError,
    guestMode,
    passwordRecovery,
    updatePassword,
    dismissPasswordRecovery,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useAuth();
  const [newRecoveryPassword, setNewRecoveryPassword] = useState('');
  const recoveryDialogRef = useRef<HTMLFormElement>(null);

  useFocusTrap(recoveryDialogRef, passwordRecovery, dismissPasswordRecovery);

  const canonicalRoute: V2ModuleRoute = normalizeV2Route(state.activeRoute);

  useEffect(() => {
    const titles: Record<DomainRoute, string> = {
      'command-center': 'Heimdal — Command Center',
      intelligence: 'Heimdal — AI Intelligence',
      productivity: 'Heimdal — Productivity, Calendar & Tasks',
      ventures: 'Heimdal — Ventures & Opportunity Intelligence',
      clients: 'Heimdal — Clients & CRM',
      finance: 'Heimdal — Finance (KES)',
      learning: 'Heimdal — Learning & Academic LMS',
      school: 'Heimdal — Academic Units & Learning',
      wellness: 'Heimdal — Wellness & Training',
      knowledge: 'Heimdal — Knowledge Graph & Inbox',
      automations: 'Heimdal — Automations & Integrations',
      analytics: 'Heimdal — Growth, Analytics & Vault',
      settings: 'Heimdal — Preferences & AI Permissions',
      waitlist: 'Heimdal — Idea/Project Waitlist & Incubator',
      history: 'Heimdal — Achievements & Work History',
      'calendar-tasks': 'Heimdal — Productivity, Calendar & Alarms',
      agent: 'Heimdal — AI Intelligence',
    };
    document.title = titles[state.activeRoute] ?? 'Heimdal — Personal Intelligence OS';
  }, [state.activeRoute]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      syncWidgetSnapshotToAndroid(state, v2Data.achievementPointsLog);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    state,
    v2Data.achievementPointsLog,
  ]);

  useEffect(() => {
    return subscribeAndroidDeepLinks((evt) => {
      if (evt.type === 'navigate' && evt.route) {
        setActiveRoute(evt.route);
        triggerNativeHaptic('light');
        return;
      }
      if (evt.type === 'toggle-focus') {
        toggleFocusLock();
        triggerNativeHaptic('medium');
        return;
      }
      if (evt.type === 'toggle-task' && evt.taskId) {
        togglePriorityTask(evt.taskId);
        triggerNativeHaptic('success');
        return;
      }
      if (evt.type === 'capture' || evt.type === 'shared-text') {
        setQuickCaptureOpen(true);
        if (evt.sharedTitle || evt.sharedText || evt.sharedUrl) {
          window.dispatchEvent(
            new CustomEvent('heimdal:prefill-capture', {
              detail: {
                title: evt.sharedTitle ?? '',
                text: evt.sharedText ?? '',
                url: evt.sharedUrl ?? '',
              },
            })
          );
        }
        triggerNativeHaptic('light');
      }
    });
  }, [setActiveRoute, setQuickCaptureOpen, toggleFocusLock, togglePriorityTask]);

  const showAuthGate = !authReady || (!user && !guestMode);

  return (
    <div className="relative min-h-screen w-full text-on-surface overflow-x-clip">
      <ConstellationBackground />

      {showAuthGate ? (
        <AuthGate />
      ) : (
        <>
          <div className="relative z-10 isolate min-h-screen w-full flex flex-col lg:flex-row">
            <Sidebar />

            <div className="flex-1 min-w-0 flex flex-col pb-24 lg:pb-0">
              <TopBar />

              {user && !emailVerified && (
                <div
                  role="status"
                  className="glass-tint-amber border-b border-warning/40 px-4 lg:px-gutter-xl py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-body-sm text-on-warning-container"
                >
                  <div className="min-w-0">
                    <span>
                      Verify <strong>{user.email}</strong> to enable cloud sync. Local edits stay cached offline meanwhile.
                    </span>
                    {(authNotice || authError) && (
                      <span className="block text-[12px] text-on-surface mt-0.5">
                        {authError ?? authNotice}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={resendVerificationEmail}
                      className="min-h-[34px] px-3 rounded-lg glass-btn text-on-surface font-label text-label-sm cursor-pointer"
                    >
                      Resend Email
                    </button>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={refreshVerificationStatus}
                      className="min-h-[34px] px-3 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
                    >
                      I&apos;ve Verified
                    </button>
                  </div>
                </div>
              )}

              {ringingAlarms.length > 0 && (
                <div
                  role="alert"
                  className="glass-tint-amber border-b border-warning/60 px-4 lg:px-gutter-xl py-2.5 flex flex-col gap-2 text-on-warning-container"
                >
                  {ringingAlarms.map((alarm) => (
                    <div
                      key={alarm.id}
                      className="flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AlarmClock className="w-4 h-4 text-warning shrink-0 animate-bounce" />
                        <span className="font-title text-title-sm text-on-surface truncate">
                          Alarm: {alarm.title}
                        </span>
                        <span className="font-mono text-mono-sm text-on-warning-container">
                          ({new Date(alarm.triggerAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => snoozeAlarm(alarm.id, 5)}
                          className="min-h-[32px] px-3 rounded-lg glass-btn-amber font-label text-label-sm cursor-pointer"
                        >
                          Snooze 5m
                        </button>
                        <button
                          type="button"
                          onClick={() => dismissAlarm(alarm.id)}
                          className="min-h-[32px] px-3 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex-1 flex flex-col xl:flex-row min-w-0">
                <ErrorBoundary
                  key={`view-${state.activeRoute}`}
                  variant="view"
                  title="This domain module hit a display error"
                >
                  {canonicalRoute === 'command-center' && <CommandCenterView />}
                  {canonicalRoute === 'intelligence' && <IntelligenceView />}
                  {canonicalRoute === 'productivity' && <ProductivityView />}
                  {state.activeRoute === 'waitlist' ? (
                    <WaitlistIncubatorView />
                  ) : canonicalRoute === 'ventures' ? (
                    <VenturesMetricsView />
                  ) : null}
                  {canonicalRoute === 'clients' && <ClientPipelineView />}
                  {canonicalRoute === 'finance' && <FinanceView />}
                  {canonicalRoute === 'learning' && <AcademicUnitsView />}
                  {canonicalRoute === 'wellness' && <PersonalWellnessView />}
                  {canonicalRoute === 'knowledge' && <KnowledgeView />}
                  {canonicalRoute === 'automations' && <AutomationsView />}
                  {state.activeRoute === 'history' ? (
                    <HistoryAchievementsView />
                  ) : canonicalRoute === 'analytics' ? (
                    <AnalyticsView />
                  ) : null}
                  {canonicalRoute === 'settings' && <SettingsView />}
                </ErrorBoundary>

                {canonicalRoute === 'command-center' && (
                  <ErrorBoundary
                    variant="view"
                    title="Context drawer hit a display error"
                  >
                    <ContextDrawer />
                  </ErrorBoundary>
                )}
              </div>

              <div className="px-4 lg:px-gutter-xl pb-4">
                <LegalFooterStrip />
              </div>
            </div>
          </div>

          <MobileNavBar />
          <CommandPaletteModal />
          <QuickCaptureModal />
          <WeeklyReviewModal />
          <TunnelVisionModal />
          <SettingsModal />
          <OnboardingTutorial />
        </>
      )}

      {/* Password Recovery Modal */}
      {passwordRecovery && (
        <div
          className="fixed inset-0 z-50 bg-[#020614]/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-modal-title"
        >
          <form
            ref={recoveryDialogRef}
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await updatePassword(newRecoveryPassword);
              if (ok) {
                setNewRecoveryPassword('');
                pushToast('Password updated successfully.', 'success');
              }
            }}
            className="w-full max-w-md glass-modal rounded-2xl p-6 flex flex-col gap-4"
          >
            <div>
              <h2 id="recovery-modal-title" className="font-headline text-headline-md text-on-surface">
                Set New Password
              </h2>
              <p className="text-body-sm text-on-surface-variant mt-1">
                Choose a new password for {user?.email ?? 'your Heimdal account'}.
              </p>
            </div>
            {authError && (
              <div
                role="alert"
                className="glass-tint-amber rounded-lg px-3 py-2 text-body-sm text-on-warning-container"
              >
                {authError}
              </div>
            )}
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newRecoveryPassword}
              onChange={(e) => setNewRecoveryPassword(e.target.value)}
              placeholder="New password (at least 6 characters)"
              className="w-full min-h-[44px] glass-input rounded-lg px-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={authLoading}
                onClick={dismissPasswordRecovery}
                className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={authLoading}
                className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-lg cursor-pointer"
              >
                {authLoading ? 'Updating...' : 'Save Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Feedback Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-24 lg:bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm pointer-events-none"
        >
          {toasts.map((t) => {
            const borderCls =
              t.tone === 'success'
                ? 'glass-tint-emerald text-on-success-container'
                : t.tone === 'warning'
                ? 'glass-tint-amber text-on-warning-container'
                : 'glass-tint-cyan text-on-primary-container';
            return (
              <div
                key={t.id}
                className={`px-3.5 py-2.5 rounded-xl text-body-sm font-label ${borderCls}`}
              >
                {t.message}
              </div>
            );
          })}
        </div>
      )}
      <OfflineIndicator />
      <CookieConsentBanner />
      <LegalDocsModal
        onNavigateSettingsDeletion={
          user || guestMode ? () => setActiveRoute('settings') : undefined
        }
      />
    </div>
  );
};

export default function App() {
  if (isOAuthPopupWindow()) {
    return <OAuthPopupCallback />;
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceProvider>
          <HeimdalV2Provider>
            <GoogleWorkspaceProvider>
              <WorkspaceShell />
            </GoogleWorkspaceProvider>
          </HeimdalV2Provider>
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
