import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Keyboard,
  List,
  Minimize2,
  Maximize2,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  TUTORIAL_STEPS,
  type TutorialActionType,
  type TutorialCategory,
} from '../data/tutorialSteps';
import type { ThemeMode } from '../types/neuralTrack';
import { useFocusTrap } from '../hooks/useFocusTrap';

const CATEGORIES: TutorialCategory[] = [
  'Core',
  'AI & Capture',
  'Business',
  'Growth & Systems',
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const OnboardingTutorial: React.FC = () => {
  const {
    data,
    tutorialOpen,
    tutorialStepIndex,
    setTutorialStepIndex,
    completeTutorial,
    dismissTutorial,
    setQuickCaptureOpen,
    setTheme,
  } = useHeimdalV2();

  const {
    state,
    setActiveRoute,
    setCommandPaletteOpen,
    setTunnelVisionOpen,
    setWeeklyReviewOpen,
    toggleDrawer,
    pushToast,
  } = useWorkspace();

  const [minimized, setMinimized] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const welcomeDialogRef = useRef<HTMLDivElement>(null);

  const totalSteps = TUTORIAL_STEPS.length;
  const isWelcome = tutorialStepIndex === 0;

  useFocusTrap(welcomeDialogRef, tutorialOpen && isWelcome);
  const activeStep = useMemo(() => {
    if (tutorialStepIndex <= 0) return null;
    return TUTORIAL_STEPS[Math.min(tutorialStepIndex - 1, totalSteps - 1)] ?? null;
  }, [tutorialStepIndex, totalSteps]);

  // Navigate to the step's module automatically when viewing a walkthrough step
  useEffect(() => {
    if (!tutorialOpen || !activeStep) return;
    setActiveRoute(activeStep.route);
    setTocOpen(false);
  }, [tutorialOpen, activeStep, setActiveRoute]);

  // Measure target element for subtle non-blocking spotlight highlight
  const updateSpotlight = useCallback(() => {
    if (!tutorialOpen || minimized || !activeStep?.spotlightSelector) {
      setSpotlightRect(null);
      return;
    }
    const el = document.querySelector(activeStep.spotlightSelector);
    if (!el) {
      setSpotlightRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) {
      setSpotlightRect(null);
      return;
    }
    const pad = 6;
    setSpotlightRect({
      top: Math.max(4, rect.top - pad),
      left: Math.max(4, rect.left - pad),
      width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
      height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
    });
  }, [tutorialOpen, minimized, activeStep]);

  useEffect(() => {
    if (!tutorialOpen || minimized || !activeStep?.spotlightSelector) {
      setSpotlightRect(null);
      return;
    }
    const t1 = window.setTimeout(updateSpotlight, 90);
    const t2 = window.setTimeout(updateSpotlight, 320);
    window.addEventListener('resize', updateSpotlight);
    window.addEventListener('scroll', updateSpotlight, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', updateSpotlight);
      window.removeEventListener('scroll', updateSpotlight, true);
    };
  }, [tutorialOpen, minimized, activeStep, state.activeRoute, updateSpotlight]);

  const handleAction = (type: TutorialActionType) => {
    switch (type) {
      case 'open-command-palette':
        setCommandPaletteOpen(true);
        break;
      case 'open-quick-capture':
        setQuickCaptureOpen(true);
        break;
      case 'open-tunnel-vision':
        setTunnelVisionOpen(true);
        break;
      case 'open-weekly-review':
        setWeeklyReviewOpen(true);
        break;
      case 'toggle-context-drawer':
        toggleDrawer();
        break;
      case 'cycle-theme': {
        const order: ThemeMode[] = ['god', 'dark', 'light'];
        const currentIdx = order.indexOf(data.preferences.theme);
        const nextTheme = order[(currentIdx + 1) % order.length];
        setTheme(nextTheme);
        pushToast(
          `Switched to ${nextTheme === 'god' ? 'God Mode' : nextTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}.`,
          'primary'
        );
        break;
      }
    }
  };

  const handleNext = useCallback(() => {
    if (tutorialStepIndex >= totalSteps) {
      completeTutorial();
      pushToast('Feature guide complete — reopen anytime from the Guide button in the Top Bar.', 'success');
      return;
    }
    setMinimized(false);
    setTutorialStepIndex(tutorialStepIndex + 1);
  }, [tutorialStepIndex, totalSteps, completeTutorial, pushToast, setTutorialStepIndex]);

  const handlePrev = useCallback(() => {
    setMinimized(false);
    setTutorialStepIndex(Math.max(0, tutorialStepIndex - 1));
  }, [tutorialStepIndex, setTutorialStepIndex]);

  const handleSkip = useCallback(() => {
    dismissTutorial();
    pushToast('Tutorial paused — click Guide in the top bar anytime to resume.', 'primary');
  }, [dismissTutorial, pushToast]);

  // Keyboard navigation when tutorial is open and user isn't typing in a field
  useEffect(() => {
    if (!tutorialOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'Escape') {
        if (isWelcome) {
          handleSkip();
        } else {
          setMinimized((prev) => !prev);
        }
      } else if (!isWelcome && !minimized && e.key === 'ArrowRight') {
        handleNext();
      } else if (!isWelcome && !minimized && e.key === 'ArrowLeft') {
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tutorialOpen, isWelcome, minimized, handleNext, handlePrev, handleSkip]);

  if (!tutorialOpen) return null;

  // Step 0: Welcome Overview & Feature Directory Modal
  if (isWelcome) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#020614]/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-welcome-title"
      >
        <div
          ref={welcomeDialogRef}
          tabIndex={-1}
          className="w-full max-w-3xl glass-modal rounded-2xl p-5 sm:p-7 flex flex-col gap-5 my-auto max-h-[92dvh] overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-4 border-b border-outline-variant pb-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl glass-tint-cyan flex items-center justify-center text-primary shrink-0">
                <Compass className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-on-surface-variant flex flex-wrap items-center gap-1.5">
                  <span>New User Walkthrough</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{totalSteps} Core Guides</span>
                </div>
                <h2
                  id="onboarding-welcome-title"
                  className="font-headline text-headline-lg text-on-surface mt-0.5 text-balance"
                >
                  Welcome to Heimdal — Step-by-Step Feature Guide
                </h2>
                <p className="text-body-sm text-on-surface-variant mt-1 max-w-2xl">
                  Take a guided tour across every core module. As you step through, Heimdal automatically navigates to each workspace area and shows you exactly how to use it.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSkip}
              aria-label="Skip tutorial"
              className="w-9 h-9 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 4-Category Feature Map */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {CATEGORIES.map((category) => {
              const items = TUTORIAL_STEPS.map((s, i) => ({ step: s, num: i + 1 })).filter(
                (entry) => entry.step.category === category
              );
              return (
                <div
                  key={category}
                  className="bg-surface-container/70 border border-outline-variant rounded-xl p-3.5 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-1.5">
                    <span className="font-title text-title-sm text-on-surface">{category}</span>
                    <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                      {items.length} steps
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {items.map(({ step, num }) => (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => {
                          setMinimized(false);
                          setTutorialStepIndex(num);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-surface-container-high text-body-sm text-on-surface flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-primary tabular-nums shrink-0">
                            {String(num).padStart(2, '0')}.
                          </span>
                          <span className="truncate group-hover:text-primary transition-colors">
                            {step.title}
                          </span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant">
            <p className="text-body-sm text-on-surface-variant">
              Click any topic above to jump directly, or follow the full guided sequence.
            </p>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleSkip}
                className="min-h-[40px] px-4 py-2 rounded-xl glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                Skip for Now
              </button>
              <button
                type="button"
                onClick={() => {
                  setMinimized(false);
                  setTutorialStepIndex(1);
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl glass-btn-primary text-on-primary font-label text-label-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 shrink-0" />
                <span>Start Step-by-Step Guide</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!activeStep) return null;

  const progressPct = Math.round((tutorialStepIndex / totalSteps) * 100);
  const isLastStep = tutorialStepIndex >= totalSteps;

  return (
    <>
      {/* Non-blocking live spotlight frame around the current feature's UI area */}
      {spotlightRect && !minimized && (
        <div
          aria-hidden="true"
          className="fixed z-40 pointer-events-none rounded-xl border-2 border-primary shadow-[0_0_0_4px_rgba(34,211,238,0.18)] transition-all duration-200"
          style={{
            top: spotlightRect.top,
            left: spotlightRect.left,
            width: spotlightRect.width,
            height: spotlightRect.height,
          }}
        >
          {activeStep.spotlightLabel && (
            <span className="absolute -top-6 left-2 px-2 py-0.5 rounded bg-primary text-on-primary font-label text-[11px] whitespace-nowrap shadow-sm">
              {activeStep.spotlightLabel}
            </span>
          )}
        </div>
      )}

      {/* Floating Interactive Guide Dock */}
      <aside
        aria-label="Heimdal Step-by-Step Feature Guide"
        className={`fixed z-50 transition-all duration-200 ${
          minimized
            ? 'bottom-20 lg:bottom-5 right-4 w-auto max-w-[calc(100vw-2rem)]'
            : 'bottom-20 lg:bottom-5 right-3 left-3 sm:left-auto sm:right-5 sm:w-[440px] max-h-[78dvh]'
        }`}
      >
        {minimized ? (
          <div className="glass-modal rounded-xl px-3.5 py-2.5 flex items-center gap-3 shadow-xl border border-primary/40">
            <BookOpen className="w-4 h-4 text-primary shrink-0" />
            <div className="min-w-0">
              <div className="font-mono text-[11px] text-primary tabular-nums">
                Step {String(tutorialStepIndex).padStart(2, '0')} / {totalSteps}
              </div>
              <div className="font-title text-title-sm text-on-surface truncate max-w-[190px]">
                {activeStep.title}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              aria-label="Expand feature guide"
              className="min-h-[34px] px-2.5 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Resume</span>
            </button>
            <button
              type="button"
              onClick={handleSkip}
              aria-label="Close feature guide"
              className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="glass-modal rounded-2xl border border-primary/35 flex flex-col max-h-[78dvh] overflow-hidden shadow-2xl">
            {/* Progress Bar */}
            <div className="w-full h-1 bg-surface-container-highest shrink-0">
              <div
                className="h-full bg-primary transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Dock Header */}
            <div className="px-4 pt-3.5 pb-3 border-b border-outline-variant flex items-start justify-between gap-2.5 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-on-surface-variant">
                  <span className="font-mono text-primary tabular-nums font-medium">
                    Step {String(tutorialStepIndex).padStart(2, '0')} / {totalSteps}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeStep.category}</span>
                  {activeStep.shortcut && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-on-surface">{activeStep.shortcut}</span>
                    </>
                  )}
                </div>
                <h2 className="font-headline text-headline-md text-on-surface mt-1 text-balance">
                  {activeStep.title}
                </h2>
                <p className="text-body-sm text-on-surface-variant mt-0.5">
                  {activeStep.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setTocOpen((prev) => !prev)}
                  aria-expanded={tocOpen}
                  aria-label="All guide steps"
                  title="Jump to any feature"
                  className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                    tocOpen ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimize guide to explore page"
                  title="Minimize guide"
                  className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  aria-label="Close guide"
                  title="Close guide"
                  className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Expandable Table of Contents Drawer inside Dock */}
            {tocOpen ? (
              <div className="p-3.5 overflow-y-auto flex-1 flex flex-col gap-1.5 bg-surface-container/50">
                <div className="flex items-center justify-between px-1 pb-1.5 border-b border-outline-variant">
                  <span className="font-title text-title-sm text-on-surface">
                    Jump to Any Feature
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTocOpen(false);
                      setTutorialStepIndex(0);
                    }}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    Welcome Overview
                  </button>
                </div>
                {TUTORIAL_STEPS.map((step, idx) => {
                  const num = idx + 1;
                  const isCurrent = num === tutorialStepIndex;
                  const isVisited = num < tutorialStepIndex;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => {
                        setTutorialStepIndex(num);
                        setTocOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isCurrent
                          ? 'glass-btn-cyan text-primary'
                          : 'hover:bg-surface-container-high text-on-surface'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] tabular-nums shrink-0 text-on-surface-variant">
                          {String(num).padStart(2, '0')}
                        </span>
                        <span className="text-body-sm truncate">{step.title}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 text-[11px] text-on-surface-variant">
                        <span>{step.category}</span>
                        {isVisited && <Check className="w-3.5 h-3.5 text-success" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Main Step Content */
              <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3.5">
                <p className="text-body-md text-on-surface leading-relaxed">
                  {activeStep.summary}
                </p>

                <div className="flex flex-col gap-2.5">
                  <div className="text-xs font-title text-on-surface-variant">
                    How to use it
                  </div>
                  <ol className="flex flex-col gap-2">
                    {activeStep.howToUse.map((item, idx) => (
                      <li
                        key={item.heading}
                        className="bg-surface-container/75 border border-outline-variant rounded-xl p-3 flex items-start gap-2.5"
                      >
                        <span className="w-5 h-5 rounded-md bg-primary-container text-primary font-mono text-[11px] font-semibold inline-flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-title text-body-sm font-semibold text-on-surface">
                            {item.heading}
                          </div>
                          <p className="text-body-sm text-on-surface-variant mt-0.5 leading-relaxed">
                            {item.detail}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Pro Tip */}
                <div className="rounded-xl border border-outline-variant bg-surface-container-low/70 p-3 flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <p className="text-body-sm text-on-surface-variant leading-relaxed">
                    <strong className="text-on-surface font-medium">Tip: </strong>
                    {activeStep.proTip}
                  </p>
                </div>

                {/* Interactive Action / Live Module Link */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {activeStep.interactiveAction && (
                    <button
                      type="button"
                      onClick={() => handleAction(activeStep.interactiveAction!.type)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg glass-btn-cyan font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{activeStep.interactiveAction.label}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute(activeStep.route);
                      setMinimized(true);
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg glass-btn text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Try Live Screen</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Dock Footer Navigation */}
            <div className="px-4 py-3 border-t border-outline-variant bg-surface-container-low/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrev}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg glass-btn text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{tutorialStepIndex === 1 ? 'Overview' : 'Previous'}</span>
                </button>
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-on-surface-variant pl-1">
                  <Keyboard className="w-3 h-3" />
                  <span>← / →</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!isLastStep && (
                  <button
                    type="button"
                    onClick={handleSkip}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-body-sm text-on-surface-variant hover:text-on-surface cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Skip
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNext}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isLastStep ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Finish Guide</span>
                    </>
                  ) : (
                    <>
                      <span>Next</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};
