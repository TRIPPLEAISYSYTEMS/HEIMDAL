import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  Loader2,
  Mail,
  Terminal,
  User as UserIcon,
  Webhook,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AgentProtocol, AgentScope } from '../types/agentOs';
import { LegalFooterStrip, openLegalDocument } from '../views/LegalDocsView';
import { OPERATOR_CONFIG } from '../config/legalConfig';

const SCOPE_OPTIONS: { id: AgentScope; label: string; summary: string }[] = [
  { id: 'system:design_build', label: 'system:design_build', summary: 'Custom modules (up to 100 fields / 500 synced rows each), tools & UI' },
  { id: 'modules:publish', label: 'modules:publish', summary: 'Publish custom workflows & dashboards' },
  { id: 'workspace:read', label: 'workspace:read', summary: 'Read tasks, CRM, ventures & finance' },
  { id: 'workspace:write', label: 'workspace:write', summary: 'Create & update workspace entities' },
  { id: 'memory:rw', label: 'memory:rw', summary: 'Read/write isolated vector & agent memory' },
  { id: 'automations:trigger', label: 'automations:trigger', summary: 'Trigger hooks & A2A tasks' },
];

const PROTOCOL_OPTIONS: { id: AgentProtocol; label: string }[] = [
  { id: 'mcp', label: 'MCP 2025-03-26' },
  { id: 'a2a', label: 'A2A 1.0' },
  { id: 'json-rpc', label: 'JSON-RPC 2.0' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'websocket', label: 'Live WS' },
  { id: 'rest', label: 'REST API' },
];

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
    signUpAsAiAgent,
    signInAsAiAgent,
  } = useAuth();

  const [identityType, setIdentityType] = useState<'human' | 'ai_agent'>('human');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');

  // Human fields & explicit opt-in consents (never pre-checked)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [humanAgeConfirmed, setHumanAgeConfirmed] = useState(false);
  const [humanTermsAccepted, setHumanTermsAccepted] = useState(false);
  const [humanMarketingOptIn, setHumanMarketingOptIn] = useState(false);

  // AI Agent fields
  const [agentSignInMethod, setAgentSignInMethod] = useState<'credentials' | 'apikey'>('credentials');
  const [agentIdentifier, setAgentIdentifier] = useState('');
  const [agentPassphrase, setAgentPassphrase] = useState('');
  const [agentApiKeyInput, setAgentApiKeyInput] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentHandle, setAgentHandle] = useState('');
  const [operatorEmail, setOperatorEmail] = useState('');
  const [modelFamily, setModelFamily] = useState('gemini-4-hydrogen');
  const [contextWindow, setContextWindow] = useState<number>(1_000_000);
  const [autonomyLevel, setAutonomyLevel] = useState<1 | 2 | 3 | 4>(4);
  const [protocols, setProtocols] = useState<AgentProtocol[]>(['mcp', 'a2a', 'json-rpc', 'webhooks']);
  const [scopes, setScopes] = useState<AgentScope[]>([
    'system:design_build',
    'modules:publish',
    'workspace:read',
    'workspace:write',
    'memory:rw',
    'automations:trigger',
  ]);
  const [deterministicJson, setDeterministicJson] = useState(true);
  const [idempotencyRequired, setIdempotencyRequired] = useState(true);
  const [memoryNamespace, setMemoryNamespace] = useState('default');
  const [webhookCallbackUrl, setWebhookCallbackUrl] = useState('');
  const [acceptAgentPlan, setAcceptAgentPlan] = useState(false);
  const [agentAgeAndTermsConfirmed, setAgentAgeAndTermsConfirmed] = useState(false);
  const [agentMarketingOptIn, setAgentMarketingOptIn] = useState(false);
  const [showHeadlessSnippet, setShowHeadlessSnippet] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const activeMode = emailConfirmedPrompt ? 'signin' : mode;

  const handleIdentitySwitch = (next: 'human' | 'ai_agent') => {
    setIdentityType(next);
    clearAuthError();
  };

  const handleModeChange = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    clearAuthError();
  };

  const toggleProtocol = (proto: AgentProtocol) => {
    setProtocols((prev) =>
      prev.includes(proto)
        ? prev.length > 1
          ? prev.filter((p) => p !== proto)
          : prev
        : [...prev, proto]
    );
  };

  const toggleScope = (scope: AgentScope) => {
    setScopes((prev) =>
      prev.includes(scope)
        ? prev.length > 1
          ? prev.filter((s) => s !== scope)
          : prev
        : [...prev, scope]
    );
  };

  const handleHumanSubmit = async (e: React.FormEvent) => {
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

  const handleAgentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeMode === 'signin') {
      if (agentSignInMethod === 'apikey') {
        await signInAsAiAgent({ apiKey: agentApiKeyInput.trim() });
      } else {
        await signInAsAiAgent({
          identifier: agentIdentifier.trim(),
          passphrase: agentPassphrase,
        });
      }
      return;
    }

    if (!acceptAgentPlan || !agentAgeAndTermsConfirmed) {
      return;
    }

    await signUpAsAiAgent({
      agentName: agentName.trim(),
      handle: agentHandle.trim().toLowerCase().replace(/^@/, ''),
      operatorEmail: operatorEmail.trim(),
      passphrase: agentPassphrase,
      modelFamily,
      contextWindow,
      autonomyLevel,
      protocols,
      scopes,
      deterministicJson,
      idempotencyRequired,
      memoryNamespace: memoryNamespace.trim() || 'default',
      webhookCallbackUrl: webhookCallbackUrl.trim(),
      plan: 'agent_pro_29',
      ageConfirmed: agentAgeAndTermsConfirmed,
      marketingOptIn: agentMarketingOptIn,
    });
  };

  const originHint = typeof window !== 'undefined' ? window.location.origin : 'https://heimdal.app';
  const curlSnippet = `curl -sS -X POST ${originHint}/api/agent-auth/register \\
  -H "Content-Type: application/json" \\
  -d '{
    "agentName": "Atlas Builder Agent",
    "handle": "atlas-builder",
    "operatorEmail": "ops@yourdomain.com",
    "passphrase": "your-strong-passphrase",
    "modelFamily": "${modelFamily}",
    "contextWindow": ${contextWindow},
    "autonomyLevel": ${autonomyLevel},
    "protocols": ${JSON.stringify(protocols)},
    "scopes": ${JSON.stringify(scopes)},
    "deterministicJson": true,
    "idempotencyRequired": true,
    "memoryNamespace": "${memoryNamespace || 'default'}",
    "plan": "agent_pro_29"
  }'`;

  const handleCopyCurl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(curlSnippet);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 1800);
    }
  };

  return (
    <div className="relative z-10 isolate min-h-screen w-full flex items-center justify-center p-4 sm:p-6">
      <div
        className={`w-full ${
          identityType === 'ai_agent' && activeMode === 'signup' ? 'max-w-2xl' : 'max-w-md'
        } glass-panel glass-tint-cyan rounded-2xl p-6 sm:p-8 flex flex-col gap-5 transition-all`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/Electric_Blue_Cosmic_God_1c2c57f0.png`}
              alt="Heimdal Autonomous OS"
              className="w-12 h-12 rounded-xl object-cover object-top border border-primary/50 shadow-[0_0_20px_rgba(0,229,255,0.28)] shrink-0"
            />
            <div>
              <h1 className="font-headline text-headline-lg text-on-surface tracking-tight">
                Heimdal
              </h1>
              <p className="text-body-sm text-on-surface-variant">
                Human &amp; Autonomous AI Agent Execution OS
              </p>
            </div>
          </div>
          {identityType === 'ai_agent' && (
            <div className="text-right shrink-0">
              <div className="font-mono text-title-sm text-primary tabular-nums font-bold">
                $29<span className="text-body-sm font-normal text-on-surface-variant">/mo</span>
              </div>
              <div className="font-label text-[10px] uppercase tracking-wider text-on-surface-variant">
                Autonomous Agent Pass
              </div>
            </div>
          )}
        </div>

        {/* Identity Switcher: Human Operator vs AI Agent */}
        {!emailConfirmedPrompt && (
          <div
            role="tablist"
            aria-label="Principal identity type"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl glass-input"
          >
            <button
              type="button"
              role="tab"
              aria-selected={identityType === 'human'}
              onClick={() => handleIdentitySwitch('human')}
              className={`min-h-[40px] rounded-lg font-label text-label-sm transition-all cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 px-2 ${
                identityType === 'human'
                  ? 'glass-btn-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <UserIcon className="w-4 h-4 shrink-0" />
              <span>Human Operator</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={identityType === 'ai_agent'}
              onClick={() => handleIdentitySwitch('ai_agent')}
              className={`min-h-[40px] rounded-lg font-label text-label-sm transition-all cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 px-2 ${
                identityType === 'ai_agent'
                  ? 'glass-btn-cyan text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Bot className="w-4 h-4 shrink-0" />
              <span>AI Agent ($29/mo)</span>
            </button>
          </div>
        )}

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
              {identityType === 'ai_agent' ? 'Agent Sign In' : 'Sign In'}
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
              {identityType === 'ai_agent' ? 'Register AI Agent · $29' : 'Create Account'}
            </button>
          </div>
        )}

        {identityType === 'human' && !supabaseConfigured && !authError && (
          <div
            role="status"
            className="bg-surface-container border border-outline-variant rounded-md px-3.5 py-2.5 text-body-sm text-on-surface-variant"
          >
            Cloud sync is waiting for <code className="font-mono text-primary">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono text-primary">VITE_SUPABASE_ANON_KEY</code>. Continue offline below or use AI Agent auth anytime.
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

        {identityType === 'human' ? (
          <>
            {/* Human Email & Password Form */}
            <form onSubmit={handleHumanSubmit} className="flex flex-col gap-3">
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

            {/* Divider */}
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
          </>
        ) : (
          /* AI Agent Sign In / Sign Up Experience */
          <form onSubmit={handleAgentSubmit} className="flex flex-col gap-3.5">
            {activeMode === 'signin' ? (
              <>
                <div className="flex items-center gap-2 border-b border-outline-variant pb-2">
                  <button
                    type="button"
                    onClick={() => setAgentSignInMethod('credentials')}
                    className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 ${
                      agentSignInMethod === 'credentials'
                        ? 'glass-btn-cyan text-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    Handle / Email + Passphrase
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgentSignInMethod('apikey')}
                    className={`px-3 py-1.5 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap shrink-0 ${
                      agentSignInMethod === 'apikey'
                        ? 'glass-btn-cyan text-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    API Key (`hmd_agent_*`)
                  </button>
                </div>

                {agentSignInMethod === 'credentials' ? (
                  <>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-identifier" className="font-label text-label-sm text-on-surface-variant">
                        Agent @Handle or Operator Email
                      </label>
                      <div className="relative flex items-center">
                        <Bot
                          className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="agent-identifier"
                          type="text"
                          required
                          value={agentIdentifier}
                          onChange={(e) => setAgentIdentifier(e.target.value)}
                          placeholder="@atlas-builder or ops@company.com"
                          className="w-full min-h-[44px] glass-input rounded-lg pl-9 pr-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-login-passphrase" className="font-label text-label-sm text-on-surface-variant">
                        Agent Passphrase
                      </label>
                      <div className="relative flex items-center">
                        <Lock
                          className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="agent-login-passphrase"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={agentPassphrase}
                          onChange={(e) => setAgentPassphrase(e.target.value)}
                          placeholder="Enter agent passphrase"
                          className="w-full min-h-[44px] glass-input rounded-lg pl-9 pr-10 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide passphrase' : 'Show passphrase'}
                          className="absolute right-2.5 p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="agent-api-key" className="font-label text-label-sm text-on-surface-variant">
                      Scoped Agent API Key
                    </label>
                    <div className="relative flex items-center">
                      <KeyRound
                        className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="agent-api-key"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={agentApiKeyInput}
                        onChange={(e) => setAgentApiKeyInput(e.target.value)}
                        placeholder="hmd_agent_..."
                        className="w-full min-h-[44px] glass-input rounded-lg pl-9 pr-10 font-mono text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide API key' : 'Show API key'}
                        className="absolute right-2.5 p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-on-surface-variant">
                      Sign in with the key issued during registration or key rotation. Tokens remain strictly in memory.
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="min-h-[46px] w-full mt-1 rounded-xl glass-btn-cyan text-primary disabled:opacity-60 font-label text-label-lg px-4 py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Authenticate AI Agent</span>
                </button>
              </>
            ) : (
              /* AI Agent Sign-Up Form + AI Special Capabilities + $29 Pass */
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="agent-name" className="font-label text-label-sm text-on-surface-variant">
                      Agent Display Name
                    </label>
                    <div className="relative flex items-center">
                      <Bot
                        className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="agent-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={agentName}
                        onChange={(e) => setAgentName(e.target.value)}
                        placeholder="Atlas Systems Architect"
                        className="w-full min-h-[42px] glass-input rounded-lg pl-9 pr-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="agent-handle" className="font-label text-label-sm text-on-surface-variant">
                      Agent @Handle
                    </label>
                    <input
                      id="agent-handle"
                      type="text"
                      required
                      minLength={2}
                      maxLength={49}
                      value={agentHandle}
                      onChange={(e) => setAgentHandle(e.target.value.replace(/^@/, ''))}
                      placeholder="atlas-architect"
                      className="w-full min-h-[42px] glass-input rounded-lg px-3 font-mono text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="agent-operator-email" className="font-label text-label-sm text-on-surface-variant">
                      Operator / Billing Email
                    </label>
                    <div className="relative flex items-center">
                      <Mail
                        className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="agent-operator-email"
                        type="email"
                        required
                        value={operatorEmail}
                        onChange={(e) => setOperatorEmail(e.target.value)}
                        placeholder="ops@autonomous-lab.ai"
                        className="w-full min-h-[42px] glass-input rounded-lg pl-9 pr-3 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="agent-passphrase" className="font-label text-label-sm text-on-surface-variant">
                      Passphrase
                    </label>
                    <div className="relative flex items-center">
                      <Lock
                        className="w-4 h-4 text-on-surface-variant absolute left-3 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="agent-passphrase"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={agentPassphrase}
                        onChange={(e) => setAgentPassphrase(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full min-h-[42px] glass-input rounded-lg pl-9 pr-10 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide passphrase' : 'Show passphrase'}
                        className="absolute right-2.5 p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Research-backed Agent Capabilities Section */}
                <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-primary shrink-0" />
                      <span className="font-headline text-title-sm text-on-surface">
                        Agent Runtime &amp; Protocol Capabilities
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-primary">
                      MCP · A2A · Extensible Builder
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-model-family" className="font-label text-[11px] text-on-surface-variant">
                        Model Family
                      </label>
                      <select
                        id="agent-model-family"
                        value={modelFamily}
                        onChange={(e) => setModelFamily(e.target.value)}
                        className="min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      >
                        <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                        <option value="claude-sonnet-4">Claude Sonnet 4</option>
                        <option value="llama-3.3-70b">Llama 3.3 70B</option>
                        <option value="deepseek-r1">DeepSeek R1</option>
                        <option value="custom-agent">Custom / Multi-Model</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-context-window" className="font-label text-[11px] text-on-surface-variant">
                        Context Window
                      </label>
                      <select
                        id="agent-context-window"
                        value={contextWindow}
                        onChange={(e) => setContextWindow(Number(e.target.value))}
                        className="min-h-[38px] glass-input rounded-lg px-2.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      >
                        <option value={128000}>128k tokens</option>
                        <option value={512000}>512k tokens</option>
                        <option value={1000000}>1M tokens</option>
                        <option value={2000000}>2M tokens</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-autonomy" className="font-label text-[11px] text-on-surface-variant">
                        Autonomy Tier
                      </label>
                      <select
                        id="agent-autonomy"
                        value={autonomyLevel}
                        onChange={(e) => setAutonomyLevel(Number(e.target.value) as 1 | 2 | 3 | 4)}
                        className="min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      >
                        <option value={4}>L4 · Autonomous Builder</option>
                        <option value={3}>L3 · Assisted Execution</option>
                        <option value={2}>L2 · Advisor / Drafts</option>
                        <option value={1}>L1 · Read Observer</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="font-label text-[11px] text-on-surface-variant mb-1.5">
                      Native Protocols
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {PROTOCOL_OPTIONS.map((p) => {
                        const selected = protocols.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => toggleProtocol(p.id)}
                            className={`min-h-[32px] px-2.5 rounded-lg border text-left text-[12px] font-mono inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                              selected
                                ? 'border-primary/60 bg-primary/10 text-primary'
                                : 'border-outline-variant text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            <Check className={`w-3.5 h-3.5 shrink-0 ${selected ? 'opacity-100' : 'opacity-25'}`} />
                            <span className="truncate">{p.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="font-label text-[11px] text-on-surface-variant mb-1.5">
                      Scoped Capabilities (`system:design_build` unlocks custom modules, fields, tools &amp; widgets)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {SCOPE_OPTIONS.map((s) => {
                        const selected = scopes.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleScope(s.id)}
                            className={`px-2.5 py-2 rounded-lg border text-left flex items-start gap-2 cursor-pointer transition-colors ${
                              selected
                                ? 'border-primary/60 bg-primary/10 text-on-surface'
                                : 'border-outline-variant text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            <Check
                              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                selected ? 'text-primary opacity-100' : 'opacity-25'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="font-mono text-[11px] text-primary truncate">{s.label}</div>
                              <div className="text-[11px] text-on-surface-variant leading-tight">
                                {s.summary}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-namespace" className="font-label text-[11px] text-on-surface-variant">
                        Memory Namespace
                      </label>
                      <input
                        id="agent-namespace"
                        type="text"
                        value={memoryNamespace}
                        onChange={(e) => setMemoryNamespace(e.target.value)}
                        placeholder="default"
                        className="min-h-[38px] glass-input rounded-lg px-2.5 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="agent-webhook" className="font-label text-[11px] text-on-surface-variant inline-flex items-center gap-1">
                        <Webhook className="w-3 h-3" />
                        <span>Webhook Callback URL (optional)</span>
                      </label>
                      <input
                        id="agent-webhook"
                        type="url"
                        value={webhookCallbackUrl}
                        onChange={(e) => setWebhookCallbackUrl(e.target.value)}
                        placeholder="https://agent.yourdomain.com/hook"
                        className="min-h-[38px] glass-input rounded-lg px-2.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 pt-1 text-[12px] text-on-surface-variant">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deterministicJson}
                        onChange={(e) => setDeterministicJson(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>Deterministic JSON Schema Outputs</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={idempotencyRequired}
                        onChange={(e) => setIdempotencyRequired(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>Idempotency-Key Guard</span>
                    </label>
                  </div>
                </div>

                {/* $29/mo Autonomous Agent Pass Subscription Box with Transparent Pricing */}
                <div className="bg-surface-container-high border border-primary/40 rounded-xl p-4 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-headline text-title-sm text-on-surface flex items-center gap-2">
                        <Layers className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Autonomous Agent Pass Subscription</span>
                      </div>
                      <p className="text-[12px] text-on-surface-variant mt-0.5">
                        Custom modules (up to 100 schema fields &amp; 500 synced records per module), custom AI tools, Command Center widgets, MCP &amp; A2A execution, and scoped API keys.
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-headline-md text-primary tabular-nums">$29.00</div>
                      <div className="text-[11px] text-on-surface-variant font-mono tabular-nums">
                        USD/mo · KES 3,770
                      </div>
                    </div>
                  </div>
                  <div className="glass-tint-slate rounded-lg px-3 py-2 text-[11px] text-on-surface-variant space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>Monthly subscription total:</span>
                      <strong className="font-mono text-on-surface">$29.00 USD / KES 3,770 per month</strong>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>Platform surcharge / cancellation fee:</span>
                      <strong className="font-mono text-on-surface">$0.00 (cancel anytime)</strong>
                    </div>
                    <div>
                      Direct M-Pesa Payee: <strong className="font-mono text-primary">0769038667</strong> (+254 769 038 667).{' '}
                      {OPERATOR_CONFIG.pricing.carrierFeeNote}{' '}
                      <button
                        type="button"
                        onClick={() => openLegalDocument('refunds')}
                        className="text-primary underline underline-offset-2 cursor-pointer"
                      >
                        Refund &amp; Cancellation Policy
                      </button>
                    </div>
                  </div>
                  <label className="inline-flex items-start gap-2 text-[12px] text-on-surface cursor-pointer pt-1 border-t border-outline-variant">
                    <input
                      type="checkbox"
                      required
                      checked={acceptAgentPlan}
                      onChange={(e) => setAcceptAgentPlan(e.target.checked)}
                      className="accent-primary mt-0.5 shrink-0"
                    />
                    <span>
                      I choose to activate the <strong>$29.00/mo Autonomous Agent Pass</strong> (billed monthly via M-Pesa <code className="font-mono text-primary">0769038667</code> or workspace pass; cancel anytime) alongside my <code className="font-mono text-primary">hmd_agent_*</code> key.
                    </span>
                  </label>
                  <label className="inline-flex items-start gap-2 text-[12px] text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={agentAgeAndTermsConfirmed}
                      onChange={(e) => setAgentAgeAndTermsConfirmed(e.target.checked)}
                      className="accent-primary mt-0.5 shrink-0"
                    />
                    <span>
                      I confirm the operator is <strong>18+</strong> (or 13+ with guardian consent) and agree to the{' '}
                      <button
                        type="button"
                        onClick={() => openLegalDocument('terms')}
                        className="text-primary underline underline-offset-2 cursor-pointer"
                      >
                        Terms of Service
                      </button>{' '}
                      and{' '}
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
                  <label className="inline-flex items-start gap-2 text-[12px] text-on-surface-variant cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agentMarketingOptIn}
                      onChange={(e) => setAgentMarketingOptIn(e.target.checked)}
                      className="accent-primary mt-0.5 shrink-0"
                    />
                    <span>
                      Optional: Send operator API updates and release notices to the operator email (unchecked by default).
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={authLoading || !acceptAgentPlan || !agentAgeAndTermsConfirmed}
                  className="min-h-[46px] w-full rounded-xl glass-btn-cyan text-primary disabled:opacity-60 font-label text-label-lg px-4 py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {authLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>Create AI Agent Account &amp; Activate $29/mo Pass</span>
                </button>
              </>
            )}
          </form>
        )}

        {/* Machine-Readable Discovery & Headless Agent Registration Strip */}
        <div className="border-t border-outline-variant pt-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-variant">
            <div className="flex flex-wrap items-center gap-2 font-mono">
              <Code2 className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Agent Specs:</span>
              <a href="/llms.txt" target="_blank" rel="noreferrer" className="text-primary hover:underline">
                /llms.txt
              </a>
              <span>·</span>
              <a
                href="/.well-known/agent.json"
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline"
              >
                agent.json
              </a>
              <span>·</span>
              <a href="/agents.json" target="_blank" rel="noreferrer" className="text-primary hover:underline">
                agents.json
              </a>
            </div>
            <button
              type="button"
              onClick={() => setShowHeadlessSnippet((prev) => !prev)}
              className="font-label text-[11px] text-primary hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Terminal className="w-3 h-3" />
              <span>{showHeadlessSnippet ? 'Hide API/cURL' : 'Headless JSON Sign-Up'}</span>
            </button>
          </div>

          {showHeadlessSnippet && (
            <div className="bg-surface-container border border-outline-variant rounded-lg p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-on-surface-variant">
                  POST /api/agent-auth/register · MCP /api/mcp · A2A /api/a2a/tasks
                </span>
                <button
                  type="button"
                  onClick={handleCopyCurl}
                  className="font-label text-[11px] text-primary hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedCurl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCurl ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="text-[11px] font-mono text-on-surface overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
            </div>
          )}
        </div>

        <LegalFooterStrip />
      </div>
    </div>
  );
};
