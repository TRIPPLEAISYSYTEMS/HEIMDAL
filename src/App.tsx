import React, { useEffect, useState } from 'react';
import { AlarmClock } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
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
import { OfflineIndicator } from './components/OfflineIndicator';
import { CommandCenterView } from './views/CommandCenterView';
import { AcademicUnitsView } from './views/AcademicUnitsView';
import { VenturesMetricsView } from './views/VenturesMetricsView';
import { ClientPipelineView } from './views/ClientPipelineView';
import { PersonalWellnessView } from './views/PersonalWellnessView';
import { WaitlistIncubatorView } from './views/WaitlistIncubatorView';
import { HistoryAchievementsView } from './views/HistoryAchievementsView';
import { GoogleSyncView } from './views/GoogleSyncView';
import { AgentView } from './views/AgentView';

const WorkspaceShell: React.FC = () => {
  const { state, toasts, pushToast } = useWorkspace();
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

  useEffect(() => {
    const titles: Record<typeof state.activeRoute, string> = {
      'command-center': 'Heimdal — Command Center',
      school: 'Heimdal — Academic Units',
      ventures: 'Heimdal — Ventures & Metrics',
      clients: 'Heimdal — Client Pipeline & Scope',
      wellness: 'Heimdal — Personal Wellness',
      waitlist: 'Heimdal — Idea/Project Waitlist & Incubator',
      history: 'Heimdal — Achievements & Work History',
      'calendar-tasks': 'Heimdal — Calendar, Tasks & Alarms',
      agent: 'Heimdal — AI Agent',
    };
    document.title = titles[state.activeRoute];
  }, [state.activeRoute]);

  const showAuthGate = !authReady || (!user && !guestMode);

  return (
    <div className="relative min-h-screen w-full text-on-surface overflow-x-hidden">
      <ConstellationBackground />

      {showAuthGate ? (
        <AuthGate />
      ) : (
        <>
          <div className="relative z-10 min-h-screen w-full flex flex-col lg:flex-row">
            <Sidebar />

            <div className="flex-1 min-w-0 flex flex-col pb-24 lg:pb-0">
              <TopBar />

              {user && !emailVerified && (
                <div
                  role="status"
                  className="bg-warning-container/60 border-b border-warning/40 px-4 lg:px-gutter-xl py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-body-sm text-on-warning-container"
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
                      className="min-h-[34px] px-3 rounded bg-surface-container border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm cursor-pointer"
                    >
                      Resend Email
                    </button>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={refreshVerificationStatus}
                      className="min-h-[34px] px-3 rounded bg-primary text-on-primary hover:bg-on-primary-container font-label text-label-sm cursor-pointer"
                    >
                      I&apos;ve Verified
                    </button>
                  </div>
                </div>
              )}

              {ringingAlarms.length > 0 && (
                <div
                  role="alert"
                  className="bg-warning-container/85 border-b border-warning px-4 lg:px-gutter-xl py-2.5 flex flex-col gap-2 text-on-warning-container"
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
                          className="min-h-[32px] px-3 rounded bg-surface-container border border-outline-variant hover:border-primary/50 text-on-surface font-label text-label-sm cursor-pointer"
                        >
                          Snooze 5m
                        </button>
                        <button
                          type="button"
                          onClick={() => dismissAlarm(alarm.id)}
                          className="min-h-[32px] px-3 rounded bg-primary text-on-primary hover:bg-on-primary-container font-label text-label-sm cursor-pointer"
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
                  {state.activeRoute === 'command-center' && <CommandCenterView />}
                  {state.activeRoute === 'school' && <AcademicUnitsView />}
                  {state.activeRoute === 'ventures' && <VenturesMetricsView />}
                  {state.activeRoute === 'clients' && <ClientPipelineView />}
                  {state.activeRoute === 'wellness' && <PersonalWellnessView />}
                  {state.activeRoute === 'waitlist' && <WaitlistIncubatorView />}
                  {state.activeRoute === 'history' && <HistoryAchievementsView />}
                  {state.activeRoute === 'calendar-tasks' && <GoogleSyncView />}
                  {state.activeRoute === 'agent' && <AgentView />}
                </ErrorBoundary>

                {state.activeRoute === 'command-center' && (
                  <ErrorBoundary
                    variant="view"
                    title="Context drawer hit a display error"
                  >
                    <ContextDrawer />
                  </ErrorBoundary>
                )}
              </div>
            </div>
          </div>

          <MobileNavBar />
          <CommandPaletteModal />
          <WeeklyReviewModal />
          <TunnelVisionModal />
          <SettingsModal />
        </>
      )}

      {/* Password Recovery Modal */}
      {passwordRecovery && (
        <div
          className="fixed inset-0 z-50 bg-[#020614]/88 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-modal-title"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await updatePassword(newRecoveryPassword);
              if (ok) {
                setNewRecoveryPassword('');
                pushToast('Password updated successfully.', 'success');
              }
            }}
            className="w-full max-w-md bg-[#0B1533] border border-primary/45 rounded-xl p-6 shadow-2xl flex flex-col gap-4"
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
                className="bg-warning-container/60 border border-warning/40 rounded px-3 py-2 text-body-sm text-on-warning-container"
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
              className="w-full min-h-[44px] bg-surface-container border border-outline-variant rounded-lg px-3 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={authLoading}
                onClick={dismissPasswordRecovery}
                className="min-h-[40px] px-4 rounded-lg bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={authLoading}
                className="min-h-[40px] px-4 rounded-lg bg-primary text-on-primary hover:bg-on-primary-container font-label text-label-lg cursor-pointer"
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
                ? 'border-success/60 text-on-success-container bg-[#032B1D]'
                : t.tone === 'warning'
                ? 'border-warning/60 text-on-warning-container bg-[#341F00]'
                : 'border-primary/60 text-on-primary-container bg-[#0C1938]';
            return (
              <div
                key={t.id}
                className={`px-3.5 py-2.5 rounded border shadow-lg text-body-sm font-label ${borderCls}`}
              >
                {t.message}
              </div>
            );
          })}
        </div>
      )}
      <OfflineIndicator />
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
          <GoogleWorkspaceProvider>
            <WorkspaceShell />
          </GoogleWorkspaceProvider>
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
