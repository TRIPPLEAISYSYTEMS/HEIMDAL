# HEIMDAL --- Multi-Model AI Integration Build Plan

**Purpose:** Upgrade the existing HEIMDAL platform into a unified,
personal AI workspace where model selection, provider connections, chat,
comparison, quota tracking, and local inference are all managed inside
HEIMDAL.

**Deployment profile:** Personal use\
**Optimization priority:** Maximum legitimate free-model access\
**API policy:** Free API tiers are acceptable; no OpenAI API
integration\
**Source reviewed:** Uploaded `untitled (2).zip` codebase

------------------------------------------------------------------------

## 1. Executive decision

**Do not create a separate NEXUS AI application and do not rebuild
HEIMDAL in Next.js.** Integrate the multi-model system into the existing
HEIMDAL codebase.

The uploaded project is already a substantial application with an AI
Intelligence area, an Express backend, a provider abstraction, Supabase
authentication and persistence, AI agent tools, memory, usage records,
and a PWA. The right task is to complete and harden that existing
system, not replace it.

The final experience should be:

-   One HEIMDAL interface and one AI Intelligence workspace.
-   One model picker that exposes every configured and currently usable
    model.
-   One provider connections screen for adding/testing API credentials
    and configuring Ollama.
-   Manual model selection and an `Auto Free` routing mode.
-   A comparison mode that sends the same prompt to multiple selected
    models.
-   Live provider health, usage, quota estimates, cooldowns and
    failures.
-   Existing HEIMDAL agent roles, workspace context, memory and
    permission levels retained.
-   Official links to ChatGPT, Gemini and Claude web apps for using
    their consumer free accounts. These links are external account
    experiences, not API-backed models.
-   No OpenAI API key, OpenAI API provider, or paid OpenAI API calls.

**Important boundary:** A ChatGPT Free, Claude Free or Gemini consumer
subscription cannot generally be treated as an API key. The app must not
automate private web endpoints, reuse browser cookies, scrape responses,
or claim that those account allowances are available through the HEIMDAL
chat API. Use documented provider APIs for integrated chat and ordinary
external links for consumer web accounts.

------------------------------------------------------------------------

## 2. What the uploaded codebase already contains

### 2.1 Existing stack

The repository is not a Next.js app. It currently uses:

  Area                  Existing implementation
  --------------------- --------------------------------------
  Frontend              React 19, TypeScript, Vite
  Styling               Tailwind CSS v4
  Icons                 Lucide React
  Backend               Express in `server.ts`
  WebSockets            `ws`
  AI SDK                `@google/genai`
  Database/auth         Supabase JS client and Supabase Auth
  Tests                 Vitest
  Build                 Vite
  Development           `tsx server.ts`
  PWA                   `vite-plugin-pwa`
  Deployment workflow   GitHub Actions → GitHub Pages

Keep this stack. Avoid introducing Next.js, a second database, a second
auth system, or a second application shell.

### 2.2 Existing AI implementation

The codebase already has:

-   `src/views/IntelligenceView.tsx` --- the current AI chat interface,
    including chat, memory and usage areas, attachments, voice controls,
    connection testing and conversation selection.
-   `src/views/AgentView.tsx` --- currently delegates to
    `IntelligenceView`.
-   `src/lib/agentProviders.ts` --- provider IDs, provider metadata,
    model options, protocol types and agent settings.
-   `server/agentService.ts` --- Gemini, Anthropic and OpenAI-compatible
    provider execution, request validation, connection tests, usage
    estimates, tool calls and provider status.
-   `server/agentTools.ts` --- tool declarations and system-instruction
    construction.
-   `server/orchestrator.ts` --- specialized agent selection.
-   `src/lib/aiOrchestratorClient.ts` --- frontend client for streamed
    agent turns, context construction and tool execution.
-   `src/lib/liveVoiceClient.ts` --- Gemini Live voice client.
-   `src/lib/agentExecutor.ts` --- HEIMDAL workspace tool execution.
-   `src/types/neuralTrack.ts` --- AI conversation, memory, usage and
    permission-related types.
-   `src/context/HeimdalV2Context.tsx` --- HEIMDAL V2 state and
    persistence integration.
-   `src/components/SettingsModal.tsx` and `src/views/SettingsView.tsx`
    --- existing settings surfaces.

### 2.3 Existing database support

The repository already includes:

-   `supabase/schema.sql`
-   `supabase/migrations/20261206_heimdal_v2.sql`

The V2 migration already defines AI-oriented tables, including:

-   `ai_providers`
-   `ai_models`
-   `ai_conversations`
-   `ai_messages`
-   `ai_memory`
-   `ai_agents`
-   `ai_agent_executions`
-   `ai_tool_registry`
-   `ai_tool_executions`
-   `ai_usage_records`

**Do not create duplicate tables for these entities.** Inspect the
complete existing schema, policies, indexes, triggers and context sync
implementation before writing any migration. Extend existing structures
only when a demonstrated requirement is missing.

### 2.4 Existing providers

`src/lib/agentProviders.ts` currently declares providers including
Gemini, NVIDIA, Qwen, OpenAI, Anthropic, Groq, DeepSeek, Mistral,
OpenRouter, Together, xAI, Fireworks and a custom/Ollama endpoint.

`server/agentService.ts` already routes Gemini through the Google SDK,
Anthropic through its native protocol and several others through an
OpenAI-compatible request implementation.

This is a useful foundation, but the current catalogue is not a verified
free-model catalogue. It contains providers that may require paid API
billing, model identifiers that may have changed, and an OpenAI API
entry that conflicts with this project's no-OpenAI-API requirement.

### 2.5 Important gaps and risks found

1.  **No free-tier-aware model registry:** model options are hard-coded
    in `AGENT_PROVIDERS`; there is no reliable `free`, quota source,
    current availability or pricing validation layer.
2.  **Provider status only means configured:**
    `getProvidersWithStatus()` checks whether an environment variable
    exists. It does not prove that a model is reachable or that free
    quota remains.
3.  **No central model router:** the current chat flow uses the selected
    provider/model. It does not implement an `Auto Free` mode with
    capability matching, quota awareness and safe fallback.
4.  **Streaming is not truly token-streamed:** `/api/agent/stream`
    currently awaits the completed `runAgentTurn()` result and then
    emits chunks of the finished text. Replace this with genuine
    upstream streaming where supported. Clearly label providers that
    only support non-streaming responses.
5.  **Backend routes need user authentication:** the Express AI
    endpoints shown in `server.ts` use origin checks and IP-based rate
    limits, but the inspected chat/provider routes do not verify a
    Supabase user session. An allowed origin is not authentication. Add
    server-side Supabase JWT verification and user authorization.
6.  **GitHub Pages is static hosting:** `.github/workflows/deploy.yml`
    builds and deploys `dist/` to GitHub Pages. It does not run the
    Express server. The AI backend, provider secrets and WebSocket voice
    route cannot run on GitHub Pages.
7.  **Current default provider is not aligned with the goal:**
    `DEFAULT_AGENT_SETTINGS` selects NVIDIA. Change the default to an
    actually configured, verified free provider/model, or show a setup
    state if none is connected.
8.  **Provider and model metadata need validation:** do not assume a
    model ID, free status, vision support, tool support or context
    length is current just because it appears in the existing static
    list.
9.  **No OpenAI API should be called:** remove OpenAI from selectable
    API providers and reject `provider: "openai"` server-side. Do not
    remove generic OpenAI-compatible protocol support; that protocol is
    used by independent providers such as Groq and OpenRouter.
10. **Local Ollama needs a network design:** a cloud-hosted backend
    cannot access the user's `127.0.0.1`. Support local Ollama when
    HEIMDAL is running locally, or provide a secure, user-initiated
    private tunnel/companion approach for a remotely hosted HEIMDAL. Do
    not expose Ollama publicly without authentication and network
    restrictions.

------------------------------------------------------------------------

## 3. Target architecture

Preserve the current Vite + React + Express + Supabase architecture.

``` text
HEIMDAL FRONTEND (existing React/Vite app)
  |
  | Supabase-authenticated requests
  v
EXISTING EXPRESS SERVER (server.ts)
  |
  +-- Auth middleware: verify Supabase access token
  |
  +-- AI API routes
  |     +-- GET  /api/agent/catalog
  |     +-- GET  /api/agent/providers
  |     +-- POST /api/agent/providers/test
  |     +-- POST /api/agent/chat
  |     +-- POST /api/agent/stream
  |     +-- POST /api/agent/compare
  |     +-- GET  /api/agent/usage
  |     +-- POST /api/agent/route-preview
  |
  +-- AI ROUTER
  |     +-- Model registry
  |     +-- Free eligibility / pricing metadata
  |     +-- Capability matching
  |     +-- Provider health
  |     +-- Quota and cooldown manager
  |     +-- Manual / Auto Free / Auto Best selection
  |     +-- Error classification and safe fallback
  |
  +-- PROVIDER ADAPTERS
  |     +-- Gemini
  |     +-- OpenRouter
  |     +-- Groq
  |     +-- Cloudflare Workers AI
  |     +-- Cerebras
  |     +-- Hugging Face (only supported inference products)
  |     +-- Ollama / custom local endpoint
  |     +-- Existing other providers, opt-in and clearly marked paid/unknown
  |
  +-- EXISTING HEIMDAL AGENT ORCHESTRATION
  |     +-- Agent roles
  |     +-- Workspace context
  |     +-- Memory
  |     +-- Tool permissions and approvals
  |
  v
EXISTING SUPABASE PROJECT
  +-- Existing AI tables
  +-- Existing user/workspace data
  +-- Existing RLS
```

### Deployment decision

The full-stack app must be deployed to a host that runs the existing
Express server, not GitHub Pages alone.

Recommended deployment options:

-   A Node-compatible application host for the existing Express server
    and built Vite frontend.
-   A small VPS if you want maximum control and a stable route to a
    locally managed Ollama companion.
-   GitHub Pages may remain as a static preview only, but AI requests
    must point to a separately deployed, authenticated backend.

Prefer same-origin frontend/backend deployment where possible. If
separate origins are required, configure exact allowed origins and
bearer-token authentication. Never use `*` CORS for authenticated AI
endpoints.

The production start command must be tested against the actual Node
runtime. The package currently uses `node server.ts` for `start`; verify
that the deployed Node version supports the project's TypeScript
execution assumptions or use a deliberate server build/start command. Do
not silently assume the GitHub Pages workflow launches the server.

------------------------------------------------------------------------

## 4. Product experience: all controls inside HEIMDAL

The user should not need to visit provider dashboards to switch models
after credentials have been configured.

### 4.1 AI Intelligence workspace

Upgrade the existing Intelligence view rather than creating a separate
application.

Add or refine these controls:

-   **Model selector:** provider, model, free/paid/unknown label,
    cloud/local label and health state.
-   **Routing selector:** `Manual`, `Auto Free`, `Auto Best`.
-   **Task profile:** General, Reasoning, Coding, Vision, Long Context,
    Fast.
-   **Provider indicator:** show the provider and exact model that
    actually answered.
-   **Fallback indicator:** visibly disclose when the router switched
    providers.
-   **Compare action:** choose 2--4 available models and run the same
    prompt concurrently.
-   **Conversation actions:** retain current conversation history,
    rename/delete and attachments.
-   **Generation controls:** stop, regenerate, copy and retry.
-   **Failure recovery:** show useful errors and a retry option without
    losing the user's prompt.

Do not hide provider changes. In manual mode, never silently substitute
another model.

### 4.2 Connections screen

Add a dedicated provider connections panel inside the existing HEIMDAL
settings/AI area.

For each provider show:

-   Provider name and official documentation link.
-   Connection type: API, local endpoint or external web shortcut.
-   Credential status: not configured, configured, test passed,
    rate-limited, invalid credentials or unavailable.
-   API key input with masked display and reveal-on-demand.
-   Save, test, disable and disconnect actions.
-   Model discovery/refresh action where the provider supports it.
-   Free-tier policy and data-use notice link.
-   Last test time and latency.

For personal deployment, keys can initially be stored as server-side
environment secrets. If the UI allows entering and saving keys per user,
implement authenticated encrypted server-side credential storage. Never
save provider keys in `localStorage`, Vite `VITE_*` variables, workspace
JSON or client-readable Supabase rows.

External consumer account shortcuts should be a separate section:

-   ChatGPT --- open official website
-   Gemini --- open official website
-   Claude --- open official website

Label these as **External account access**. Do not show them as
connected API providers or claim their web free-tier quotas are usable
through the HEIMDAL chat engine.

### 4.3 Model library

Create an in-app searchable model library.

Filters:

-   Free verified
-   Free status unknown
-   Paid
-   Local
-   Vision
-   Tool/function calling
-   Reasoning
-   Coding
-   Streaming
-   Context length
-   Provider

Every model record should carry:

-   Provider key
-   Exact provider model ID
-   Display name
-   Free classification: `verified_free`, `free_limited`, `paid`,
    `unknown`
-   Pricing metadata and last verified date
-   Capabilities
-   Context length if known
-   Streaming support
-   Tool support
-   Vision support
-   Availability state
-   Discovery source

Do not use a static model list as proof that a model is free. Refresh
provider catalogues from documented endpoints when available. For
providers without a catalogue endpoint, use a maintained configuration
with a source URL and verification timestamp.

### 4.4 Usage and quota centre

Show:

-   Requests today and this month.
-   Tokens where reported.
-   Estimated cost.
-   Provider/model breakdown.
-   Recent latency and errors.
-   Rate-limit cooldowns.
-   Last successful connection test.
-   Quota confidence: provider-reported, locally estimated or unknown.

Do not invent exact remaining quota. Some providers do not expose it. In
that case show observed usage and rate-limit state, clearly labelled as
estimates.

------------------------------------------------------------------------

## 5. Provider integration plan

### Priority 1: first operational providers

Implement these first, subject to checking their current official
free-tier terms and model availability during development:

1.  **Google Gemini API** --- native provider adapter; retain existing
    Gemini Live voice functionality.
2.  **OpenRouter** --- use its documented API and retrieve the currently
    eligible free-model catalogue. Support its free-model routing only
    when the returned model is explicitly free.
3.  **Groq** --- use the documented API and currently available model
    IDs.
4.  **Cloudflare Workers AI** --- add an adapter and account-level
    configuration.
5.  **Cerebras** --- add an adapter if the user's account has access to
    a free allocation.

### Priority 2: optional providers

6.  Hugging Face supported inference products.
7.  Ollama local endpoint.
8.  NVIDIA NIM, Qwen/DashScope, DeepSeek, Mistral, Together and
    Fireworks as optional providers. Mark each `paid`, `free_limited` or
    `unknown` according to verified current terms. Do not include them
    in `Auto Free` unless verified eligible.

### OpenAI exclusion

-   Remove the `openai` provider from `AGENT_PROVIDERS`.
-   Remove OpenAI API key instructions from `.env.example`.
-   Reject OpenAI provider IDs in server validation.
-   Remove any OpenAI API connection UI.
-   Do not remove generic OpenAI-compatible protocol handling.
-   OpenAI may appear only as an external ChatGPT website shortcut, with
    no API connection.

### Provider adapter contract

Keep a shared provider interface, but extend it to expose capabilities
and structured errors.

Suggested contract:

``` ts
export type FreeTierStatus =
  | "verified_free"
  | "free_limited"
  | "paid"
  | "unknown";

export interface ModelDescriptor {
  providerId: string;
  modelId: string;
  displayName: string;
  freeTierStatus: FreeTierStatus;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  contextWindow?: number;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  lastVerifiedAt?: string;
  sourceUrl?: string;
}

export interface ProviderError {
  providerId: string;
  code:
    | "rate_limited"
    | "quota_exhausted"
    | "auth_failed"
    | "model_unavailable"
    | "timeout"
    | "network"
    | "invalid_request"
    | "unknown";
  retryable: boolean;
  retryAfterMs?: number;
  message: string;
}
```

The actual adapter interface should support:

-   `listModels()` where officially supported.
-   `generate()` for non-streaming.
-   `stream()` for genuine upstream streaming.
-   `healthCheck()`.
-   Provider error normalization.
-   Usage extraction.
-   Model capability metadata.

Do not claim streaming support for an adapter until it consumes the
provider's real stream.

------------------------------------------------------------------------

## 6. Routing and free-quota logic

### 6.1 Modes

**Manual** - Use exactly the selected provider/model. - If it fails,
show the failure and offer alternatives. - Never silently change models.

**Auto Free** - Consider only `verified_free` or `free_limited` models
that are enabled and within locally observed/provider-reported limits. -
Exclude `paid` and `unknown` models. - Match the request to required
capabilities. - Rank eligible models using health, recent latency,
capability match and observed quota state. - Explain the chosen
provider/model. - If no eligible model remains, say so; never route to a
paid model silently.

**Auto Best** - Rank all enabled models according to task suitability,
quality preference, reliability and user cost ceiling. - Default the
cost ceiling to zero for this project. - Require explicit user opt-in
before using any paid model.

### 6.2 Fallback policy

Classify errors before fallback:

  -----------------------------------------------------------------------
  Error                               Automatic fallback
  ----------------------------------- -----------------------------------
  429 / quota exhausted               Yes, in Auto modes; apply cooldown

  500 / 502 / 503 / 504               Yes, limited retry then fallback

  Timeout / network error             Yes, limited retry then fallback

  Invalid API key / 401 / 403         Do not repeatedly retry; mark
                                      provider auth error

  Invalid model / 404                 Refresh catalogue or mark model
                                      unavailable

  Invalid request / unsupported       Do not retry unchanged request
  capability                          

  User cancellation                   Stop immediately
  -----------------------------------------------------------------------

Important: if a stream has already delivered content to the user, do not
silently restart the same answer on another model. Mark the partial
response and offer a deliberate retry/fallback action.

### 6.3 Quota state

Use provider headers and official usage endpoints where available.
Maintain a local request/token ledger for providers that do not expose
remaining quota.

Suggested in-memory/cache state:

``` ts
interface ProviderQuotaSnapshot {
  providerId: string;
  status: "available" | "cooldown" | "exhausted" | "unknown";
  remainingRequests?: number;
  remainingTokens?: number;
  resetAt?: string;
  source: "provider_reported" | "locally_estimated" | "unknown";
  updatedAt: string;
}
```

Persist observed usage in the existing `ai_usage_records` table. Avoid
adding a second usage ledger unless the existing schema cannot support a
specific required field.

------------------------------------------------------------------------

## 7. HEIMDAL-specific integration requirements

This is not a generic chatbot replacement. It must work with the
platform's existing intelligence features.

### Preserve

-   The existing seven specialized agent roles.
-   The current workspace context snapshot.
-   AI memory and memory categories.
-   Existing tool declarations and tool execution.
-   Existing AI permission levels L1--L4.
-   Pending approval flows for consequential actions.
-   Existing attachments and document handling where supported by the
    selected model.
-   Existing Gemini Live voice feature.
-   Existing conversation history and usage display.
-   Existing theme, navigation and mobile responsiveness.
-   Existing Supabase RLS and offline behavior.

### Provider capability differences

Not all providers support the same tool-call schema, file types, vision,
context length or streaming behavior.

The router must inspect the selected model's capabilities before
dispatch. For models without tool calling, provide a safe text-only
response path or disable agent actions for that turn. Never pretend that
a provider supports tools when it does not.

Do not bypass HEIMDAL's permission system when changing provider
adapters. Model-generated tool calls must continue through the existing
risk map, approval workflow and `executeAgentToolCalls` path.

### Conversation history and persistence

Use the existing `ai_conversations`, `ai_messages`, `ai_memory` and
`ai_usage_records` tables where their columns fit. The frontend
currently has conversation state in `HeimdalV2Context`; inspect its
load/save/sync logic before changing persistence.

Avoid introducing a parallel `conversations` and `messages` schema.
Preserve backward compatibility with existing stored conversations and
the current default conversation.

------------------------------------------------------------------------

## 8. Security and hosting requirements

This is a personal deployment, but the backend still needs real access
control.

### Required backend security work

1.  Verify the Supabase access token on every protected `/api/agent/*`
    request.
2.  Derive the user ID from the verified token; never accept a
    client-supplied user ID as authoritative.
3.  Keep service-role keys and all provider API keys on the server.
4.  Do not expose secrets through `VITE_*` variables.
5.  Restrict CORS to the actual HEIMDAL origin(s).
6.  Apply authenticated per-user request limits in addition to IP
    limits.
7.  Validate request body sizes, attachments, model IDs and provider
    IDs.
8.  Set upstream timeouts and cancellation propagation.
9.  Sanitize upstream error responses; do not leak secrets or raw stack
    traces.
10. Protect provider test endpoints from unauthenticated use.
11. Keep Ollama bound to localhost/private network unless a secure
    tunnel is explicitly configured.
12. Log provider/model/status/latency, but avoid logging full prompts,
    attachments or secrets by default.

### Guest mode

Guest mode must not be able to consume server-side provider API keys.
Either disable cloud AI in guest mode or require an authenticated user
session before calling protected AI endpoints. Local-only inference can
be considered separately.

### Deployment

The current GitHub Actions workflow deploys only static `dist/` assets
to GitHub Pages. This does not host `server.ts`, Express API routes or
WebSocket routes.

For the integrated platform, deploy the full-stack HEIMDAL Node server
on a Node-compatible host. Keep GitHub as source control and CI. Update
deployment documentation and workflows only after selecting and
validating the target host.

------------------------------------------------------------------------

## 9. Suggested file-level implementation plan

Reuse the existing files first. Add only the missing modules.

### Existing files to update

  ----------------------------------------------------------------------------
  File                                 Planned work
  ------------------------------------ ---------------------------------------
  `src/lib/agentProviders.ts`          Remove OpenAI API provider; correct
                                       provider metadata; add provider/model
                                       status types and routing settings; keep
                                       compatible IDs where possible

  `server/agentService.ts`             Refactor provider dispatch to adapter
                                       modules; retain existing Gemini,
                                       Anthropic and compatible-provider
                                       behavior where enabled

  `server.ts`                          Add Supabase auth middleware, protected
                                       routes,
                                       catalogue/compare/usage/route-preview
                                       endpoints and genuine streaming

  `src/lib/aiOrchestratorClient.ts`    Add bearer-token auth, routing mode,
                                       model selection, compare and stream
                                       event handling

  `src/views/IntelligenceView.tsx`     Integrate model picker, routing mode,
                                       provider label, compare and clear
                                       fallback state into the existing UI

  `src/components/SettingsModal.tsx`   Add or link provider connection
                                       settings without duplicating existing
                                       settings

  `src/views/SettingsView.tsx`         Add AI provider/quota controls if
                                       appropriate to the current settings
                                       layout

  `src/types/neuralTrack.ts`           Extend existing AI types only where
                                       necessary

  `src/context/HeimdalV2Context.tsx`   Preserve and extend existing AI
                                       conversation/usage persistence
                                       carefully

  `.env.example`                       Document server-only provider
                                       credentials; remove OpenAI API variable

  `README.md`                          Document local full-stack development,
                                       secrets, provider setup and production
                                       hosting

  `.github/workflows/deploy.yml`       Replace or supplement static-only
                                       deployment only after the backend host
                                       is chosen
  ----------------------------------------------------------------------------

### New modules to add

``` text
server/
  ai/
    providerRegistry.ts
    modelCatalog.ts
    modelDiscovery.ts
    modelRouter.ts
    fallbackPolicy.ts
    quotaManager.ts
    providerErrors.ts
    authMiddleware.ts
    providers/
      geminiProvider.ts
      openrouterProvider.ts
      groqProvider.ts
      cloudflareProvider.ts
      cerebrasProvider.ts
      huggingfaceProvider.ts
      ollamaProvider.ts

src/
  components/
    intelligence/
      ModelPicker.tsx
      RoutingModeSelector.tsx
      ProviderBadge.tsx
      ProviderConnectionsPanel.tsx
      ModelLibrary.tsx
      CompareModelsPanel.tsx
      QuotaStatusPanel.tsx
      ExternalAIShortcuts.tsx
  lib/
    ai/
      aiApiClient.ts
      modelCatalogClient.ts
      aiTypes.ts

tests/
  ai/
    modelRouter.test.ts
    fallbackPolicy.test.ts
    quotaManager.test.ts
    providerAdapters.test.ts
    aiAuth.test.ts
    compare.test.ts
```

The names are a suggested organization, not permission to duplicate
existing functionality. Before creating a file, search for an existing
implementation that can be extended.

------------------------------------------------------------------------

## 10. Phased build plan and acceptance criteria

### Phase 0 --- Baseline and safety

-   Run `npm install`/`bun install` according to the lockfile.
-   Run `npm run lint`, `npm run test` and `npm run build`.
-   Record current failures before changing code.
-   Inspect the full AI migration, Supabase RLS policies, conversation
    persistence, settings flow and deployment setup.
-   Confirm which backend host will run Express.

**Done when:** baseline results are recorded and no existing HEIMDAL
feature is removed.

### Phase 1 --- Secure existing AI backend

-   Add Supabase bearer-token verification.
-   Protect AI chat, streaming, connection-test, provider-status and
    voice routes.
-   Ensure user identity comes from the verified token.
-   Add per-user rate limits.
-   Keep server-only credentials out of the frontend.
-   Ensure guest mode cannot use server API credentials.

**Done when:** unauthenticated and guest requests cannot invoke cloud
providers; the signed-in owner can.

### Phase 2 --- Provider registry and catalogue

-   Refactor the hard-coded provider list into a central server-side
    registry.
-   Remove OpenAI API support.
-   Add the first priority provider adapters.
-   Validate current model IDs against official provider
    documentation/API responses.
-   Add free-tier classification and verification metadata.
-   Add provider test actions and clear connection status.

**Done when:** HEIMDAL shows only verified, configured models as
available and labels unknown/paid models accurately.

### Phase 3 --- Model picker and manual routing

-   Add the model selector to the existing Intelligence chat.
-   Show provider, model, free status and capability indicators.
-   Preserve current conversation and agent behavior.
-   Add exact provider/model attribution to each assistant response.
-   Save model selection to the existing conversation/preferences
    structure.

**Done when:** the user can switch between every configured model
without leaving HEIMDAL.

### Phase 4 --- Auto Free and safe fallback

-   Add Auto Free selection.
-   Add quota snapshots and cooldowns.
-   Add capability matching.
-   Add normalized provider errors.
-   Add fallback only for eligible retryable failures.
-   Make all provider switches visible.
-   Never silently select a paid or unknown model.

**Done when:** Auto Free selects only verified eligible models and
explains when no eligible model remains.

### Phase 5 --- True streaming and comparison

-   Implement upstream streaming for providers that support it.
-   Keep non-streaming adapters clearly identified.
-   Add stop/cancel behavior.
-   Add compare mode for 2--4 models.
-   Handle partial provider failures independently.
-   Store each model's result and attribution.

**Done when:** users see genuine incremental output where supported and
can compare multiple model responses side by side.

### Phase 6 --- Usage centre and local models

-   Extend usage reporting with quota source and provider health.
-   Add local Ollama support for local deployment.
-   Document the secure local-to-hosted connection model.
-   Add provider usage and latency summaries.

**Done when:** the usage screen distinguishes provider-reported values
from local estimates and Ollama works in its supported network
configuration.

### Phase 7 --- Production deployment and regression

-   Deploy frontend and Express backend together or configure a secure
    separate backend.
-   Configure production secrets.
-   Test Supabase auth redirects and RLS.
-   Test desktop and mobile.
-   Test offline mode does not falsely report cloud AI availability.
-   Run lint, unit tests, integration tests and production build.
-   Test existing HEIMDAL modules: workspace, CRM, finance, learning,
    wellness, automations, Google integrations, memory and AI tool
    permissions.

**Done when:** the full HEIMDAL application and its AI functionality are
reachable from the same platform, with no regressions in existing
modules.

------------------------------------------------------------------------

## 11. Required test matrix

  -----------------------------------------------------------------------
  Test                                Expected result
  ----------------------------------- -----------------------------------
  No provider configured              Clear setup screen; no fake
                                      available models

  Gemini configured and valid         Model test passes and chat works

  Invalid API key                     Provider shows authentication error

  Free quota exhausted                Auto Free selects another eligible
                                      provider

  All free quotas exhausted           Clear message; no paid fallback

  Manual model rate-limited           Show failure and offer
                                      alternatives; do not silently
                                      switch

  Unknown pricing                     Model excluded from Auto Free

  Model removed upstream              Mark unavailable and refresh
                                      catalogue

  Unsupported vision attachment       Explain incompatibility before
                                      dispatch

  Tool support absent                 Disable tool execution for that
                                      turn or use safe text-only mode

  Stream cancellation                 Stop upstream work where possible

  Compare with one failed provider    Show successful responses and one
                                      provider-specific error

  Guest mode                          Cannot consume server-side cloud
                                      API keys

  Unauthenticated API call            401/403

  User A requests User B data         Denied

  OpenAI API provider ID              Rejected

  ChatGPT external shortcut           Opens official site; no API call

  Ollama local mode                   Works only when the configured
                                      local/private endpoint is reachable

  Existing HEIMDAL features           Continue to pass regression tests
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 12. Master implementation prompt

Copy the prompt below into Google AI Studio or the coding agent that has
access to the complete HEIMDAL repository. Give it repository/file
editing permissions. The prompt is deliberately explicit so the coding
agent modifies the actual application rather than generating a
disconnected design or a replacement project.

------------------------------------------------------------------------

## MASTER PROMPT --- Upgrade HEIMDAL into a unified free multi-model AI workspace

You are acting as a senior full-stack engineer, software architect,
security engineer and product designer. You have access to the existing
HEIMDAL codebase.

Your task is to **inspect, modify, integrate, test and complete the
existing HEIMDAL application** so that all AI providers, models,
routing, quota tracking, comparison, connections and local inference are
accessible through the HEIMDAL platform itself.

### A. Non-negotiable project rules

1.  Work inside the existing repository. Do not create a separate
    application.
2.  Do not migrate the project to Next.js.
3.  Preserve the existing React 19 + TypeScript + Vite + Tailwind CSS v4
    frontend.
4.  Preserve the existing Express backend in `server.ts`.
5.  Preserve Supabase Auth, Supabase PostgreSQL, RLS and existing
    workspace persistence.
6.  Preserve the existing AI Intelligence UI and improve it.
7.  Preserve the existing agent roles, context snapshots, memory, tool
    execution, permission levels and approval flows.
8.  Preserve existing Google integrations, PWA behavior, offline
    workspace behavior and all non-AI HEIMDAL modules.
9.  Do not replace the existing database with a new database or create
    duplicate AI tables.
10. Do not expose any API keys in browser code, `VITE_*` variables,
    local storage or client-readable database records.
11. Do not use OpenAI API. Remove its API provider entry and reject
    OpenAI provider requests. Generic OpenAI-compatible protocol support
    must remain available for independent providers.
12. Do not reverse-engineer private provider endpoints, automate
    logged-in consumer websites, scrape model responses or reuse session
    cookies.
13. Do not label a model free unless its current free-tier status is
    verified and recorded.
14. Do not silently route a user to a paid or unknown-cost model.
15. Do not claim completion based only on generated code. Run checks and
    report actual results.

### B. Begin with repository reconnaissance

Before editing:

1.  Inspect `package.json`, README, `.env.example`, `server.ts`,
    `server/agentService.ts`, `server/agentTools.ts`,
    `server/orchestrator.ts`, `src/lib/agentProviders.ts`,
    `src/lib/aiOrchestratorClient.ts`, `src/views/IntelligenceView.tsx`,
    `src/components/SettingsModal.tsx`, `src/views/SettingsView.tsx`,
    `src/context/HeimdalV2Context.tsx`, `src/types/neuralTrack.ts`,
    `src/lib/supabase.ts`, `supabase/schema.sql`, all Supabase
    migrations and the GitHub Actions deployment workflow.
2.  Trace the complete current AI request lifecycle from the
    Intelligence UI to Express to provider adapter and back.
3.  Trace conversation, memory and usage persistence.
4.  Trace Supabase authentication and determine how the frontend can
    pass its current access token to Express.
5.  Trace current AI permission and tool approval handling.
6.  Run the current lint, tests and production build. Record baseline
    failures.
7.  Identify existing helpers and components that should be extended
    instead of duplicated.

Create a short implementation checklist and then proceed with the work.
Do not stop after writing a plan.

### C. Implement the unified provider registry

Create a server-side provider registry and normalized model catalogue.

Initial priority providers:

-   Google Gemini API
-   OpenRouter
-   Groq
-   Cloudflare Workers AI
-   Cerebras
-   Hugging Face supported inference services
-   Ollama local endpoint

Retain other existing providers only as optional integrations, with
accurate `paid`, `free_limited` or `unknown` classification.

For every provider/model, track:

-   Provider key and display name
-   Exact model identifier
-   Model display name
-   Connection type
-   Credential/configuration status
-   Free-tier status: `verified_free`, `free_limited`, `paid` or
    `unknown`
-   Pricing if available
-   Pricing/free verification date
-   Official source URL
-   Context window if verified
-   Streaming support
-   Tool/function calling support
-   Vision support
-   Other relevant capabilities
-   Current health state
-   Last successful connection test
-   Recent latency and errors

Use provider catalogue endpoints when officially available. Otherwise
use carefully maintained configuration with source URLs and verification
dates. Never fabricate model IDs or quota limits.

### D. Implement secure provider connections

Build a provider connections interface inside HEIMDAL settings/AI
workspace.

The user must be able to:

-   See every supported provider.
-   Add/configure credentials.
-   Test a connection.
-   See configured/not configured status.
-   See authentication failures and rate limits.
-   Enable/disable a provider.
-   Refresh model catalogue where supported.
-   Configure Ollama endpoint.
-   See documentation and data-use policy links.

For initial personal deployment, server environment secrets are
acceptable. If credentials are entered and stored through the UI,
implement authenticated encrypted server-side storage. Never store raw
provider keys in local storage, Vite environment variables or ordinary
user-readable database columns.

Create separate external account shortcuts for ChatGPT, Gemini and
Claude official web interfaces. Clearly label these as external web
experiences, not API integrations. Do not attempt to use consumer
account sessions as API credentials.

### E. Implement backend authentication and security first

Protect all AI endpoints with Supabase bearer-token authentication.

-   Verify access tokens server-side.
-   Derive user identity from verified claims.
-   Reject unauthenticated requests.
-   Reject guest-mode calls to server-side cloud provider keys.
-   Protect provider status and test endpoints.
-   Apply per-user and per-IP rate limits.
-   Validate all request bodies and attachment sizes.
-   Keep provider secrets server-side.
-   Configure exact CORS origins.
-   Use upstream timeouts and abort/cancellation support.
-   Sanitize provider errors.
-   Avoid logging full prompts and attachments by default.

Do not treat CORS origin validation as authentication.

### F. Implement the routing engine

Support three routing modes:

**Manual** - Use the exact selected model. - Never silently switch. -
Explain errors and offer alternative models.

**Auto Free** - Only select models classified `verified_free` or
`free_limited`. - Exclude paid and unknown-cost models. - Require
current provider configuration and healthy status. - Check known
quotas/cooldowns. - Match task capabilities. - Rank by capability fit,
reliability and observed latency. - Disclose the selected
model/provider. - If no eligible models remain, explain that no verified
free model is currently available.

**Auto Best** - Rank all enabled models by capability fit, quality
preference, health, latency and user cost ceiling. - Default the cost
ceiling to zero. - Paid usage requires explicit opt-in.

Implement normalized provider error classification. Retry only
appropriate transient errors. Apply cooldowns to 429/quota exhaustion.
Do not retry authentication failures indefinitely. Do not retry invalid
requests unchanged. Do not automatically restart a response on another
provider after streamed content has already been delivered.

### G. Implement genuine streaming

The current `/api/agent/stream` implementation waits for a complete
provider response and then emits text chunks. Replace this with genuine
upstream streaming for providers that support it.

-   Use the provider's documented streaming protocol.
-   Normalize token/delta events.
-   Include metadata identifying the actual provider and model.
-   Support cancellation and abort signals.
-   Preserve final usage and result metadata.
-   Mark non-streaming providers honestly.
-   Do not simulate live token streaming by splitting a completed
    response.

### H. Integrate with the existing HEIMDAL Intelligence view

Do not create a disconnected AI dashboard.

Integrate the following directly into the existing Intelligence
experience:

1.  Model selector.
2.  Provider selector/filter.
3.  Manual / Auto Free / Auto Best routing selector.
4.  Free/paid/unknown label.
5.  Provider health indicator.
6.  Cloud/local indicator.
7.  Capability indicators.
8.  Actual responding model attribution.
9.  Visible fallback notice.
10. Compare models action.
11. Provider connections/settings entry.
12. Quota/usage summary.
13. External account shortcuts.

Keep the existing chat history, memory, specialized agents, attachments,
voice, context drawer, workspace context, tool execution and permission
approval flows.

Ensure the user can switch models without leaving HEIMDAL. Preserve
selected model per conversation where appropriate.

### I. Implement model comparison

Add a Compare interface inside HEIMDAL.

-   Allow selection of 2--4 eligible models.
-   Send the same prompt and same permitted context snapshot to each
    selected model.
-   Run requests concurrently with independent timeout/error handling.
-   Show responses side by side.
-   Identify provider/model for every response.
-   Show latency and usage where available.
-   Allow copying a response.
-   Handle partial failure without discarding successful responses.
-   Do not let one model see another model's response unless the user
    explicitly invokes a synthesis step.

### J. Implement quota and usage monitoring

Use existing `ai_usage_records` and related AI tables wherever possible.

Track:

-   Provider/model request count.
-   Input/output tokens where reported.
-   Estimated cost.
-   Latency.
-   Success/failure.
-   Error code.
-   Rate-limit cooldown.
-   Quota source and confidence.

Use provider-reported quota/usage when documented. Otherwise show
locally estimated usage and clearly label it. Do not invent exact
remaining quota or reset times.

Add a usage screen with provider breakdown, recent errors, health,
latency and quota estimates.

### K. Add local Ollama support safely

Support Ollama as a local inference provider.

-   Detect/configure its endpoint.
-   Discover installed local models where possible.
-   Test connection.
-   Retrieve model list.
-   Support chat and streaming.
-   Respect model capabilities.
-   Keep the endpoint private.
-   Explain that hosted HEIMDAL cannot access the user's `127.0.0.1`
    directly.
-   For remote deployment, only support a secure private network or
    user-controlled tunnel; never expose an unauthenticated Ollama port
    to the public internet.

### L. Database and persistence

Use the existing HEIMDAL V2 AI schema.

Inspect the exact columns and RLS policies before changes. Prefer
existing:

-   `ai_providers`
-   `ai_models`
-   `ai_conversations`
-   `ai_messages`
-   `ai_memory`
-   `ai_agents`
-   `ai_agent_executions`
-   `ai_tool_registry`
-   `ai_tool_executions`
-   `ai_usage_records`

Do not create duplicate generic chat or provider tables. Add a
non-destructive migration only for fields that are demonstrably missing.
Preserve existing user data and old conversations.

Ensure all user-specific records remain protected by RLS.

### M. Deployment correction

The current GitHub Actions workflow deploys static `dist/` output to
GitHub Pages. GitHub Pages does not run the Express server or WebSocket
backend.

Prepare HEIMDAL for deployment on a Node-compatible host that runs the
existing Express server and serves the Vite build, or a secure separate
backend deployment.

-   Keep GitHub for source control and CI.
-   Add required production environment variable documentation.
-   Keep secrets out of Git.
-   Configure production Supabase redirect URLs.
-   Configure exact backend/frontend origins.
-   Validate the production Node runtime and server start command.
-   Test AI API routes and Gemini Live WebSocket route after deployment.
-   Do not report the static GitHub Pages build as a complete full-stack
    deployment.

### N. Tests and completion criteria

Add unit/integration tests for:

-   Provider registry validation.
-   Free-tier classification.
-   Model selection.
-   Auto Free exclusion of paid/unknown models.
-   Manual mode no-fallback behavior.
-   Retryable and non-retryable provider errors.
-   Cooldown handling.
-   Supabase auth middleware.
-   Guest-mode denial.
-   User ownership checks.
-   OpenAI provider rejection.
-   Streaming event parsing.
-   Stream cancellation.
-   Compare mode partial failures.
-   Ollama connection validation.
-   Existing AI tool permission boundaries.

Run:

``` bash
npm run lint
npm run test
npm run build
```

Also run the project's existing end-to-end tests if configured.

Fix regressions introduced by your changes. Do not conceal baseline
failures; distinguish pre-existing failures from new failures.

### O. Final deliverables

At completion, provide:

1.  A concise summary of what was changed.
2.  Exact files created and modified.
3.  Provider integrations actually implemented.
4.  Providers/models tested successfully versus merely configured.
5.  Any required environment variables.
6.  Any Supabase migration that must be applied.
7.  Hosting/deployment steps.
8.  Lint/test/build results.
9.  Known limitations, especially providers without exact quota APIs or
    genuine streaming.
10. A clear list of remaining manual steps.

**Do not stop at UI mockups, static provider cards, placeholder buttons
or hard-coded success states. All controls must perform real operations
and display truthful status.**

------------------------------------------------------------------------

## 13. Recommended execution order

For an AI coding agent, execute in this order:

1.  Reconnaissance and baseline test report.
2.  Secure Express endpoints with Supabase authentication.
3.  Provider registry and accurate model catalogue.
4.  Remove OpenAI API integration.
5.  First working Gemini + OpenRouter + Groq adapters.
6.  Model picker in the existing Intelligence view.
7.  Manual model switching.
8.  Auto Free routing and fallback.
9.  True streaming.
10. Provider connections panel.
11. Compare mode.
12. Usage/quota centre.
13. Cloudflare, Cerebras and Hugging Face adapters.
14. Ollama.
15. Production hosting and regression testing.

**Recommended milestone for the first usable release:** Gemini,
OpenRouter and Groq connected; manual model switching working inside the
existing HEIMDAL chat; provider status visible; Supabase authentication
enforced; no OpenAI API; existing agents and memory still working.

Do not begin by implementing every provider simultaneously. Get the
shared routing contract and first three adapters working, then expand.

------------------------------------------------------------------------

## 14. Definition of success

The finished HEIMDAL platform should let you open the existing AI
Intelligence area, choose a model from any connected eligible provider,
send a prompt, see the actual provider/model response, switch models in
the same conversation, compare several models, and monitor free-tier
usage --- all without leaving HEIMDAL.

When one provider runs out of free quota, Auto Free should select
another verified eligible provider where possible. If all eligible
providers are exhausted, HEIMDAL should say so rather than quietly
charging money or pretending a consumer ChatGPT subscription is an API.

**The objective is not the largest hard-coded model list. It is the
largest reliably accessible set of verified free models, integrated into
the existing HEIMDAL platform with honest status, secure credentials and
working controls.**
