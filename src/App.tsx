import React, { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConstellationBackground } from './components/ConstellationBackground';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { MobileNavBar } from './components/MobileNavBar';
import { TopBar } from './components/TopBar';
import { ContextDrawer } from './components/ContextDrawer';
import { TunnelVisionModal } from './components/TunnelVisionModal';
import { SettingsModal } from './components/SettingsModal';
import { CommandCenterView } from './views/CommandCenterView';
import { AcademicUnitsView } from './views/AcademicUnitsView';
import { VenturesMetricsView } from './views/VenturesMetricsView';
import { ClientPipelineView } from './views/ClientPipelineView';
import { PersonalWellnessView } from './views/PersonalWellnessView';
import { WaitlistIncubatorView } from './views/WaitlistIncubatorView';
import { HistoryAchievementsView } from './views/HistoryAchievementsView';

const WorkspaceShell: React.FC = () => {
  const { state, toasts } = useWorkspace();
  const {
    user,
    emailVerified,
    authReady,
    authLoading,
    authNotice,
    authError,
    guestMode,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useAuth();

  useEffect(() => {
    const titles: Record<typeof state.activeRoute, string> = {
      'command-center': 'Heimdal — Command Center',
      school: 'Heimdal — Academic Units',
      ventures: 'Heimdal — Ventures & Metrics',
      clients: 'Heimdal — Client Pipeline & Scope',
      wellness: 'Heimdal — Personal Wellness',
      waitlist: 'Heimdal — Waitlist & Incubator',
      history: 'Heimdal — Achievements & Work History',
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

            <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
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

              <div className="flex-1 flex flex-col xl:flex-row min-w-0">
                {state.activeRoute === 'command-center' && <CommandCenterView />}
                {state.activeRoute === 'school' && <AcademicUnitsView />}
                {state.activeRoute === 'ventures' && <VenturesMetricsView />}
                {state.activeRoute === 'clients' && <ClientPipelineView />}
                {state.activeRoute === 'wellness' && <PersonalWellnessView />}
                {state.activeRoute === 'waitlist' && <WaitlistIncubatorView />}
                {state.activeRoute === 'history' && <HistoryAchievementsView />}

                {state.activeRoute === 'command-center' && <ContextDrawer />}
              </div>
            </div>
          </div>

          <MobileNavBar />
          <TunnelVisionModal />
          <SettingsModal />
        </>
      )}

      {/* Toast Feedback Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm pointer-events-none"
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
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceProvider>
          <WorkspaceShell />
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
