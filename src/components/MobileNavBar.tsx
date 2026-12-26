import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  CalendarCheck,
  Dumbbell,
  GraduationCap,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  MonitorSmartphone,
  Network,
  Plus,
  Rocket,
  Settings,
  Wallet,
  Workflow,
  X,
  LucideIcon,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { usePilot } from '../context/PilotContext';
import { normalizeV2Route } from '../lib/heimdalV2Helpers';
import { triggerNativeHaptic } from '../lib/androidBridge';
import { V2ModuleRoute } from '../types/neuralTrack';
import { PWAInstallButton } from './PWAInstallButton';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface MobileNavBarProps {
  hidden?: boolean;
}

export const MobileNavBar: React.FC<MobileNavBarProps> = ({ hidden = false }) => {
  const { state, setActiveRoute, toggleFocusLock, setTunnelVisionOpen } = useWorkspace();
  const { setQuickCaptureOpen, data, startTutorial, tutorialStepIndex } = useHeimdalV2();
  const { pendingApprovals } = usePilot();
  const [moreOpen, setMoreOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  useFocusTrap(drawerRef, moreOpen && !hidden, {
    onEscape: () => setMoreOpen(false),
  });

  useEffect(() => {
    if (hidden && moreOpen) {
      setMoreOpen(false);
    }
  }, [hidden, moreOpen]);

  const rawModule = normalizeV2Route(state.activeRoute);
  const activeModule = rawModule === 'pilot' ? 'intelligence' : rawModule;

  const primaryTabs: {
    id: V2ModuleRoute | 'capture';
    label: string;
    icon: LucideIcon;
  }[] = [
    { id: 'command-center', label: 'Home', icon: LayoutDashboard },
    { id: 'intelligence', label: 'AI', icon: Bot },
    { id: 'capture', label: 'Capture', icon: Plus },
    { id: 'productivity', label: 'Tasks', icon: CalendarCheck },
  ];

  const allModules: {
    id: V2ModuleRoute;
    label: string;
    icon: LucideIcon;
  }[] = [
    { id: 'ventures', label: 'Ventures & Ideas', icon: Rocket },
    { id: 'clients', label: 'Clients & CRM', icon: Briefcase },
    { id: 'finance', label: 'Finance (KES)', icon: Wallet },
    { id: 'learning', label: 'Study Hub', icon: GraduationCap },
    { id: 'wellness', label: 'Wellness & Fitness', icon: Dumbbell },
    { id: 'knowledge', label: 'Knowledge & Graph', icon: Network },
    { id: 'automations', label: 'Automations', icon: Workflow },
    { id: 'remote', label: 'Remote Desktop', icon: MonitorSmartphone },
    { id: 'analytics', label: 'Analytics & Vault', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const isMoreActive = allModules.some((m) => m.id === activeModule);

  const handleSelect = (id: V2ModuleRoute) => {
    triggerNativeHaptic('light');
    setActiveRoute(id);
    setMoreOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  return (
    <>
      {moreOpen && !hidden && (
        <div
          className="lg:hidden fixed inset-0 z-[55] bg-[#020510]/65 backdrop-blur-sm flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Heimdal modules"
          onClick={() => setMoreOpen(false)}
        >
          <div
            ref={drawerRef}
            tabIndex={-1}
            className="glass-modal border-t border-primary/40 rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-3 max-h-[82dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-headline text-headline-md text-on-surface">
                Modules &amp; Controls
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close navigation menu"
                className="w-10 h-10 rounded-lg glass-btn text-on-surface-variant inline-flex items-center justify-center cursor-pointer touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {allModules.map((m) => {
                const Icon = m.icon;
                const active = activeModule === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelect(m.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left cursor-pointer touch-manipulation ${
                      active ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="font-label text-label-sm truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-outline-variant">
              <button
                type="button"
                onClick={() => {
                  triggerNativeHaptic('medium');
                  toggleFocusLock();
                }}
                className={`min-h-[44px] px-3 rounded-xl font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer touch-manipulation ${
                  state.focusLockActive ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface'
                }`}
              >
                <Lock className="w-4 h-4" />
                <span>Focus: {state.focusLockActive ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerNativeHaptic('light');
                  setMoreOpen(false);
                  setTunnelVisionOpen(true);
                }}
                className="min-h-[44px] px-3 rounded-xl glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer touch-manipulation"
              >
                <span>Focus Timer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerNativeHaptic('light');
                  setMoreOpen(false);
                  startTutorial(tutorialStepIndex || 0);
                }}
                className="min-h-[44px] px-3 rounded-xl glass-btn-cyan font-label text-label-sm inline-flex items-center justify-center gap-2 cursor-pointer touch-manipulation"
              >
                <BookOpen className="w-4 h-4" />
                <span>Feature Guide</span>
              </button>
              <PWAInstallButton
                variant="mobile-action"
                onAction={() => setMoreOpen(false)}
              />
            </div>

            <p className="text-[11px] font-mono text-on-surface-variant text-center">
              Currency: {data.preferences.primaryCurrency} · TZ: {data.preferences.timezone}
            </p>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile Navigation"
        aria-hidden={hidden}
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-outline-variant bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] select-none transition-opacity duration-300 ${
          hidden ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
        }`}
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {primaryTabs.map((tab) => {
            const Icon = tab.icon;
            const isCapture = tab.id === 'capture';
            const active = !isCapture && activeModule === tab.id && !moreOpen;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={isCapture ? 'Quick Capture' : tab.label}
                onClick={() => {
                  if (isCapture) {
                    triggerNativeHaptic('light');
                    setMoreOpen(false);
                    setQuickCaptureOpen(true);
                  } else {
                    handleSelect(tab.id as V2ModuleRoute);
                  }
                }}
                className={`relative min-h-[48px] h-full flex flex-col items-center justify-center gap-1 cursor-pointer touch-manipulation active:scale-95 transition-colors ${
                  isCapture
                    ? 'text-primary font-semibold'
                    : active
                    ? 'text-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-primary"
                  />
                )}
                {isCapture ? (
                  <span className="w-10 h-10 -mt-1 rounded-full glass-btn-primary text-on-primary inline-flex items-center justify-center shadow-md">
                    <Icon className="w-5 h-5" />
                  </span>
                ) : (
                  <span className="relative inline-flex">
                    <Icon className="w-5 h-5" />
                    {tab.id === 'intelligence' && pendingApprovals.length > 0 && (
                      <span
                        aria-label={`${pendingApprovals.length} pending approvals`}
                        className="w-2 h-2 rounded-full bg-warning absolute -top-0.5 -right-1"
                      />
                    )}
                  </span>
                )}
                {!isCapture && (
                  <span className={`font-label text-[11px] leading-tight whitespace-nowrap ${active ? 'font-semibold' : ''}`}>
                    {tab.label}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              triggerNativeHaptic('light');
              setMoreOpen((p) => !p);
            }}
            aria-expanded={moreOpen}
            className={`relative min-h-[48px] h-full flex flex-col items-center justify-center gap-1 cursor-pointer touch-manipulation active:scale-95 transition-colors ${
              moreOpen || isMoreActive ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {(moreOpen || isMoreActive) && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-primary"
              />
            )}
            <LayoutGrid className="w-5 h-5" />
            <span className={`font-label text-[11px] leading-tight whitespace-nowrap ${moreOpen || isMoreActive ? 'font-semibold' : ''}`}>
              More
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
