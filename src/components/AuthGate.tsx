import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LegalFooterStrip, openLegalDocument } from '../views/LegalDocsView';
import { OPERATOR_CONFIG } from '../config/legalConfig';

export const AuthGate: React.FC = () => {
  const {
    authReady,
    authLoading,
    authError,
    authNotice,
    emailConfirmedPrompt,
    supabaseConfigured,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    dismissEmailConfirmedPrompt,
    enterGuestMode,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [humanAgeConfirmed, setHumanAgeConfirmed] = useState(false);
  const [humanTermsAccepted, setHumanTermsAccepted] = useState(false);
  const [humanMarketingOptIn, setHumanMarketingOptIn] = useState(false);

  const activeMode = emailConfirmedPrompt ? 'signin' : mode;

  const handleModeChange = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeMode === 'signin') {
      await signInWithEmail(email, password);
    } else {
      if (!humanAgeConfirmed || !humanTermsAccepted) return;
      await signUpWithEmail(email, password, displayName, {
        ageConfirmed: humanAgeConfirmed,
        marketingOptIn: humanMarketingOptIn,
      });
    }
  };

  return (
    <div className="relative z-10 isolate min-h-screen w-full flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md glass-panel glass-tint-cyan rounded-2xl p-6 sm:p-8 flex flex-col gap-5 transition-all">
        <div className="flex items-center gap-3">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/Electric_Blue_Cosmic_God_1c2c57f0.png`}
            alt="Heimdal"
            className="w-12 h-12 rounded-xl object-cover object-top border border-primary/50 shadow-[0_0_20px_rgba(0,229,255,0.28)] shrink-0"
          />
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface tracking-tight">
              Heimdal
            </h1>
            <p className="text-body-sm text-on-surface-variant">
              Personal Execution &amp; Intelligence OS
            </p>
          </div>
        </div>

        {emailConfirmedPrompt ? (
          <div role="status" className="glass-tint-emerald rounded-xl p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-success/25 border border-success/50 flex items-center justify-center text-success shrink-0 mt-0.5">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-headline text-headline-md text-on-success-container">
                Email Confirmed
              </h2>
              <p className="text-body-sm text-on-surface mt-0.5">
                Your email is verified. Now log in to the Heimdal app below to access your synced workspace.
              </p>
            </div>
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl glass-input"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'signin'}
              onClick={() => handleModeChange('signin')}
              className={`min-h-[38px] rounded-lg font-label text-label-sm transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeMode === 'signin'
                  ? 'glass-btn-cyan text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'signup'}
              onClick={() => handleModeChange('signup')}
              className={`min-h-[38px] rounded-lg font-label text-label-sm transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeMode === 'signup'
                  ? 'glass-btn-cyan text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {!supabaseConfigured && !authError && (
          <div
            role="status"
            className="bg-surface-container border border-outline-variant rounded-md px-3.5 py-2.5 text-body-sm text-on-surface-variant"
          >
            Cloud sync is waiting for <code className="font-mono text-primary">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono text-primary">VITE_SUPABASE_ANON_KEY</code>. Continue offline below.
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="bg-warning-container/60 border border-warning/40 rounded-md px-3.5 py-2.5 text-body-sm text-on-warning-container"
          >
            {authError}
          </div>
        )}

        {authNotice && (
          <div
            role="status"
            className="bg-success-container/50 border border-success/40 rounded-md px-3.5 py-2.5 text-body-sm text-on-success-container"
          >
            {authNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {activeMode === 'signup' && (
            <div className="flex flex-col gap-1">
              <label htmlFor="auth-name" className="font-label text-label-sm text-on-surface-variant">
                Display Name (optional)
              </label>
              <div className="relative flex items-center">
                <UserIcon
                  className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="w-full min-h-[44px] glass-input rounded-lg pl-9 pr-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="auth-email" className="font-label text-label-sm text-on-surface-variant">
              Email Address
            </label>
            <div className="relative flex items-center">
              <Mail
                className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] glass-input rounded-lg pl-9 pr-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="auth-password"
                className="font-label text-label-sm text-on-surface-variant"
              >
                Password
              </label>
              {activeMode === 'signin' && (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => sendPasswordReset(email)}
                  className="font-label text-[11px] text-primary hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              <Lock
                className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={activeMode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={activeMode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                className="w-full min-h-[44px] glass-input rounded-lg pl-9 pr-10 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {activeMode === 'signup' && (
            <div className="glass-tint-slate rounded-xl p-3 flex flex-col gap-2 text-[12px] text-on-surface">
              <label className="inline-flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={humanAgeConfirmed}
                  onChange={(e) => setHumanAgeConfirmed(e.target.checked)}
                  className="accent-primary mt-0.5 shrink-0"
                />
                <span>
                  I confirm I am at least <strong>{OPERATOR_CONFIG.minimumAgeAdult} years old</strong> (or at least{' '}
                  {OPERATOR_CONFIG.minimumAgeHuman} with parent/legal guardian permission).
                </span>
              </label>
              <label className="inline-flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={humanTermsAccepted}
                  onChange={(e) => setHumanTermsAccepted(e.target.checked)}
                  className="accent-primary mt-0.5 shrink-0"
                />
                <span>
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegalDocument('terms')}
                    className="text-primary underline underline-offset-2 cursor-pointer"
                  >
                    Terms of Service
                  </button>{' '}
                  and have read the{' '}
                  <button
                    type="button"
                    onClick={() => openLegalDocument('privacy')}
                    className="text-primary underline underline-offset-2 cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>
              <label className="inline-flex items-start gap-2 cursor-pointer text-on-surface-variant">
                <input
                  type="checkbox"
                  checked={humanMarketingOptIn}
                  onChange={(e) => setHumanMarketingOptIn(e.target.checked)}
                  className="accent-primary mt-0.5 shrink-0"
                />
                <span>
                  Optional: Send me occasional product updates and release notes (unchecked by default; unsubscribe anytime).
                </span>
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={
              !authReady ||
              authLoading ||
              (activeMode === 'signup' && (!humanAgeConfirmed || !humanTermsAccepted))
            }
            className="min-h-[46px] w-full mt-1 rounded-xl glass-btn-primary disabled:opacity-60 font-label text-label-lg px-4 py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {authLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>
              {!authReady
                ? 'Checking session...'
                : emailConfirmedPrompt
                ? 'Log in to App'
                : activeMode === 'signin'
                ? 'Sign in with Email'
                : 'Create Account'}
            </span>
          </button>
        </form>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-outline-variant" aria-hidden="true" />
          <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
            or
          </span>
          <div className="h-px flex-1 bg-outline-variant" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={!authReady || authLoading}
            onClick={signInWithGoogle}
            className="min-h-[46px] w-full rounded-xl bg-white/88 backdrop-blur-md border border-white/80 shadow-[0_6px_20px_-4px_rgba(255,255,255,0.28),inset_0_1.5px_0_rgba(255,255,255,0.95)] text-[#0B1220] hover:bg-white/95 disabled:opacity-60 font-label text-label-lg px-4 py-2.5 inline-flex items-center justify-center gap-3 transition-all cursor-pointer"
          >
            {authLoading || !authReady ? (
              <Loader2 className="w-5 h-5 animate-spin text-[#0B1220]" />
            ) : (
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <button
            type="button"
            disabled={authLoading}
            onClick={enterGuestMode}
            className="min-h-[44px] w-full rounded-xl glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm px-4 py-2 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Continue offline (syncs when signed in online)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {emailConfirmedPrompt && (
            <button
              type="button"
              onClick={() => {
                dismissEmailConfirmedPrompt();
                setMode('signup');
              }}
              className="text-center font-label text-[11px] text-on-surface-variant hover:text-primary pt-1 cursor-pointer"
            >
              Need a different account? Back to Sign Up
            </button>
          )}
        </div>

        <LegalFooterStrip />
      </div>
    </div>
  );
};
