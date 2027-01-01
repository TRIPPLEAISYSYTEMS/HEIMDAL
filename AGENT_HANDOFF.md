# Heimdal — AI Agent Handoff & Versioned Changelog

> **MANDATORY INSTRUCTIONS FOR ALL FUTURE AI CODING AGENTS**
>
> 1. **Read this entire file before editing the repository** so you preserve architectural invariants, branding rules (`Heimdal` — never `Ultron`), and security boundaries.
> 2. **APPEND-ONLY HISTORY — DO NOT DELETE OR OVERWRITE PAST ENTRIES.** Always keep every prior version and historical milestone intact inside this file.
> 3. **Append a new semantically versioned entry (`MAJOR.MINOR.PATCH`) after every completed change** detailing: date, version, scope/summary, files & contracts affected, verification results (`vitest`, `tsc`, `build`, `py_compile`, HTTP checks), and any required manual rebuilds (e.g., Android APK / Windows EXE via GitHub Actions).
> 4. **Keep user-facing release notes in sync:** Whenever bumping the app version, update `APP_RELEASE_VERSION` and prepend the matching user-facing entry in `src/data/releaseNotes.ts`.
> 5. **Include all past history when summarizing or migrating:** If you ever reorganize docs or hand off to another agent, carry forward every historical version entry below without pruning.

---

## Current Repository State Summary

- **Latest Version:** `v2.10.3` (2027-01-01)
- **Runtime:** React + Vite SPA served by Express + WebSocket (`server.ts` on port `3000`, `0.0.0.0`).
- **Companions:**
  - Android APK wrapper in `android/` (GitHub Actions: `.github/workflows/build-android-apk.yml`).
  - Windows PC companion & native WebView2 desktop app in `heimdal-pilot/` (GitHub Actions: `.github/workflows/build-windows-app.yml`).
- **Brand Policy:** Always use **Heimdal** (`"Hey Heimdal"`, `Heimdal AI`, `Heimdal Pilot`, `Heimdal Orb Mode`, `Heimdal Remote Desktop`). Do not reintroduce `"Ultron"` anywhere in UI or source.
- **Security Docs:** `docs/security/01-security-rules.md` through `05-launch-checklist.md`.

---

## Versioned History (Append New Versions at Top of This Section — Never Delete Below)

### v2.10.3 — 2027-01-01 — Supabase Anon vs Service Role Key Swap Guards
- **Author:** AI Coding Agent
- **User Request:** Investigate server issues potentially caused by confusing the Supabase `anon` key and `service_role` key during AWS setup.
- **Findings:**
  - Putting the `anon`/`publishable` key in `SUPABASE_SERVICE_ROLE_KEY` (AWS Secrets Manager `heimdal/prod/env`) silently breaks admin operations (`DELETE /api/account`, privacy sync, and `ai_usage_records` persistence) because RLS and Auth Admin APIs reject the `anon` key — while basic token verification (`getUser`) still works unless the key/URL is wrong.
  - Putting the `service_role`/`secret` key in `VITE_SUPABASE_ANON_KEY` (frontend / GitHub Pages / Android) bypasses RLS or triggers browser rejection and requires immediate rotation in Supabase **Project Settings → API**.
- **Changes Made:**
  - `server/ai/authMiddleware.ts`: Added `classifySupabaseKeyRole()`, `getSupabaseAuthConfigStatus()`, `logSupabaseConfigCheck()`, and `resetSupabaseAuthClientsForTests()` supporting legacy JWT (`role` claim) and `sb_publishable_` / `sb_secret_` keys. Guarded `getSupabaseAdminClient()` to return `null` when an `anon`/`publishable` key is misplaced in `SUPABASE_SERVICE_ROLE_KEY`, logging clear startup warnings without printing any secret value.
  - `server.ts`: Invoked `logSupabaseConfigCheck()` on server listen so CloudWatch Logs immediately flags swapped keys on deploy.
  - `src/lib/supabase.ts`: Added `isForbiddenBrowserSupabaseKey()` and excluded `service_role` / `sb_secret_` keys from `isSupabaseConfigured`.
  - `infra/aws/README.md`: Added a clear callout distinguishing `service_role` (AWS Secrets Manager only) vs `anon` (`VITE_SUPABASE_ANON_KEY`).
  - Added `src/__tests__/supabaseKeyGuard.test.ts` and synced `src/data/releaseNotes.ts` to `2.10.3`.
- **Manual Follow-Ups Required:**
  - In **AWS Secrets Manager (`eu-north-1`) → `heimdal/prod/env`**, verify `SUPABASE_URL` matches your Supabase project URL and `SUPABASE_SERVICE_ROLE_KEY` holds the **`service_role` / `sb_secret_...`** key (not `anon` / `sb_publishable_...`), then force a new ECS deployment (`aws ecs update-service --profile heimdal --region eu-north-1 --cluster heimdal-cluster --service heimdal-service --force-new-deployment`).
  - Check GitHub repository Variables/Secrets to ensure `VITE_SUPABASE_ANON_KEY` holds the **`anon` / `sb_publishable_...`** key; if `service_role` was ever placed there, rotate it immediately in Supabase **Project Settings → API**.
- **Verification:** Run `npx vitest run src/__tests__/supabaseKeyGuard.test.ts src/__tests__/apiEndpointsAndRouting.test.ts`, `compile_applet`, and `lint_applet`.

---

### v2.10.2 — 2027-01-01 — Fix Windows Desktop PyInstaller Crash (`attempted relative import`) & Add Install/Launch Tests
- **Author:** AI Coding Agent
- **User Request:** Fix Windows crash dialog `Failed to execute script 'desktop_app' due to unhandled exception: attempted relative import with no known parent package` and run tests to ensure clean install/launch.
- **Root Cause:** `HeimdalDesktop.spec` bundled `heimdal_pilot/desktop_app.py` directly as a top-level script, leaving `__package__` unset so `from .config import ...` failed on launch. Additionally, `HeimdalDesktop.spec` omitted `heimdal_pilot.desktop_app`, `heimdal_pilot.pc_executor`, and `heimdal_pilot.remote_host` from `hiddenimports`, and `pyproject.toml` lacked explicit `[build-system]` / `[tool.setuptools.packages.find]` rules for flat-layout installs once `tests/` and `launch_desktop.py` sit beside `heimdal_pilot/`.
- **Changes Made:**
  - Created `heimdal-pilot/launch_desktop.py` top-level PyInstaller wrapper importing `heimdal_pilot.desktop_app:main`.
  - Replaced relative `from .` imports with absolute `from heimdal_pilot.*` imports across `desktop_app.py`, `daemon.py`, and `pc_executor.py`, and added package-root `sys.path` guards in `desktop_app.py` and `daemon.py` (also moved `import sys` into the stdlib import block in `daemon.py`).
  - Updated `heimdal-pilot/HeimdalDesktop.spec` to target `launch_desktop.py` and include all `heimdal_pilot.*` submodules in `hiddenimports`.
  - Added `[build-system]` and `[tool.setuptools.packages.find]` (`include = ["heimdal_pilot*"]`, `exclude = ["tests*"]`) to `heimdal-pilot/pyproject.toml` so `pip install -e ".[native]"` and `uv` installs succeed cleanly in flat layout.
  - Added `heimdal-pilot/tests/test_install_and_launch.py` and wired a pre-build `Verify package install and entrypoints` step (`py_compile` + `unittest discover -s tests -v`) into `.github/workflows/build-windows-app.yml`.
  - Synced `src/data/releaseNotes.ts` to `2.10.2`.
- **Manual Follow-Ups Required:**
  - Push `v2.10.2` to `main` and re-run **Build Heimdal Windows Desktop App** in GitHub Actions to generate and download the fixed `Heimdal-v1.0.0-windows.zip` (`Heimdal.exe`).
- **Verification:** `python3 -m py_compile` passed; zero `from .` relative imports remain in `heimdal_pilot/`; `python3 -m unittest discover -s tests -v` passed (6/6 tests, 7 runtime-dependency subTests skipped in headless Linux sandbox without `httpx`/`websockets`, strictly enforced on Windows CI); stubbed-dependency subprocess checks passed 8/8 across `launch_desktop.py`, `desktop_app.py`, `-m heimdal_pilot.desktop_app`, `daemon.py`, `-m heimdal_pilot.daemon`, and isolated `/tmp` cwd invocations; `npx vitest run` passed (18 test files, 104/104 tests); `compile_applet` (`vite build`) succeeded; `lint_applet` (`tsc --noEmit`) passed with 0 errors.

---

### v2.10.1 — 2027-01-01 — Fix Live Workspace & PC Tool Execution in Heimdal AI Chat
- **Author:** AI Coding Agent
- **User Request:** Heimdal AI claimed it logged tasks, but nothing appeared on the Dashboard.
- **Root Cause:** Three disconnected links prevented workspace/PC mutations: `executeWithRouting` and `runByokTurnStream` in `server/agentService.ts` had `supportsTools = false` (and `toolCalls: []`), `streamByokAgentTurn` in `src/lib/ai/aiApiClient.ts` omitted `toolCalls` from its return contract, and `IntelligenceView.tsx` never executed returned `toolCalls` via `processOrchestratedToolCalls` / `PilotContext`.
- **Changes Made:**
  - Enabled `supportsTools = !isConversationalPrompt(lastUserMsg)` in both `executeWithRouting` and `runByokTurnStream` (`server/agentService.ts`), returning parsed `result.toolCalls` while keeping simple greetings compact.
  - Expanded action verbs in `WORKSPACE_QUERY_REGEX` and added strict anti-hallucination guidance in `server/agentTools.ts`.
  - Returned `toolCalls` from `streamByokAgentTurn` (`src/lib/ai/aiApiClient.ts`).
  - Wired `processOrchestratedToolCalls` for workspace mutations and `dispatchAction`/`emergencyStop` for `manage_pilot_device` inside `src/views/IntelligenceView.tsx`, appending live `✓` / `⏳` / `⚠` execution receipts to replies.
  - Added regression test in `src/__tests__/pcTasksAndVoicePresets.test.ts` and synced `src/data/releaseNotes.ts` to `2.10.1`.
- **Verification:** `npx vitest run` passed (18 test files, 104/104 tests); `compile_applet` (`vite build`) succeeded; `lint_applet` (`tsc --noEmit`) passed with 0 errors.

---

### v2.10.0 — 2027-01-01 — OpenUltron-Style PC Task Execution & Heimdal Voice Presets
- **Author:** AI Coding Agent
- **User Request:** Wire OpenUltron-style PC access and task execution (apps/windows/media/clipboard, screenshot vision + GUI control, file ops, approval-gated shell/PowerShell, browser automation) into Heimdal AI & Heimdal Pilot, plus unified Heimdal Voice Presets.
- **Changes Made:**
  - **Shared PC Actions & Voice Presets (`src/lib/pilot/pcActions.ts`, `src/lib/voice/voicePresets.ts`):** Added typed PC action catalogue across all five categories (`apps`, `vision`, `files`, `shell`, `browser`) and five voice presets (`tactical`, `calm`, `analyst`, `energetic`, `silent`) with clamped speaking rates (`0.85x–1.25x`), tone instructions, local persistence (`heimdal_voice_prefs_v1`), and offline browser speech fallback.
  - **Pilot Hub & Risk Engine (`server/pilot/riskEngine.ts`, `server/pilot/pilotHub.ts`, `server/pilot/pilotRouter.ts`):** Extended capabilities (`files`, `shell`, `uiAutomation`) and `voiceSettings` (`voicePreset`, `voiceName`, `speakingRate`, `autoSpeak`). Added destructive shell command permanent blocks, raised `resultMessage` limit to 2400 chars, and accepted validated `screenshotThumbRef` frames on `pilot:step`.
  - **Windows Python Daemon (`heimdal-pilot/heimdal_pilot/pc_executor.py`, `risk_gate.py`, `daemon.py`):** Replaced placeholder fast-path handler with modular executors for apps/windows/volume/media/clipboard, screenshot capture/UI Automation/mouse/keyboard, confined user-folder file management (`resolve_confined_path` containment check), approval-gated shell/PowerShell with timeout and Emergency Stop subprocess termination, and safe browser automation (Playwright with `httpx` fallback for page reads). Enforced dual risk gate requiring `record_status == "approved"` for `confirm` tools.
  - **AI Tool Bridge & Sync (`server/agentTools.ts`, `server/agentService.ts`, `src/lib/workspaceSync.ts`, `src/components/SettingsModal.tsx`):** Updated `manage_pilot_device` with all typed desktop tool names, injected selected voice preset tone instruction into system prompts, and preserved voice preset fields across settings sync and saves.
  - **UI (`src/components/pilot/PilotPcTasksPanel.tsx`, `src/components/pilot/PilotVoicePresetsCard.tsx`, `src/views/PilotView.tsx`):** Added the **PC Tasks** tab (target PC selector, capability badges, categorized quick-action forms, live output feed, screenshot preview modal, Emergency Stop) and **Heimdal Voice Presets** card inside **Voice & Presets** (preset cards, timbre picker, speed slider, auto-speak switch, live **Preview Voice** via `/api/ai/tts` with offline fallback, PC sync).
  - **Tests & Docs:** Added `src/__tests__/pcTasksAndVoicePresets.test.ts`; synced `src/data/releaseNotes.ts` to `2.10.0`.
- **Manual Follow-Ups Required:**
  - Push `v2.10.0` to `main`, redeploy AWS backend for the updated Pilot hub/relay/AI tool bridge, and restart your local Windows `heimdal-pilot` daemon (or rebuild Windows EXE via GitHub Actions) to activate the new Python PC executors. Optional Windows packages for full hooks: `mss`, `pillow`, `pyautogui`, `pywinauto`, `pycaw`, `psutil`, `playwright`.
- **Verification:** `npx vitest run` passed (18 test files, 103/103 tests); `python3 -m py_compile` + executor & risk-gate parity checks passed; `compile_applet` (`vite build`) succeeded; `lint_applet` (`tsc --noEmit`) passed with 0 errors.

---

### v2.9.0 — 2027-01-01 — OpenUltron-Style Fast Combo Router, OmniRoute Gateway & PC-to-Phone Key Sync
- **Author:** AI Coding Agent
- **User Request:** API key routing for Heimdal was too slow — strip it out and rebuild it copying the OpenUltron (`codeWithNitish01/OpenUltron`) structure: built-in fast router + optional OmniRoute URL, NVIDIA NIM only with fast multi-key failover, full strip/rebuild, and server env keys + device BYOK + PC-to-phone sync.
- **Changes Made:**
  - **Stripped Legacy Routing:** Deleted `server/ai/modelRouter.ts` and `server/ai/fallbackPolicy.ts`. Simplified `server/ai/quotaManager.ts` into a lightweight usage/test-status counter (removed routing cooldown gates and response-header parsing from hot path). Turned `server/ai/nvidiaKeyPool.ts` into a thin facade over `comboRouter.ts`'s unified SHA-256 health map.
  - **New Shared Routing Bundle (`src/lib/ai/routingKeyBundle.ts`):** Added `RoutingKeyBundle`, `DEFAULT_OMNIROUTE_COMBO` (`heimdal-free`), `DEFAULT_NVIDIA_FAST_FALLBACK_CHAIN`, `localStorage` persistence (`heimdal_routing_bundle_v1`) with automatic migration from `heimdal_byok_keys_v1`, and live event-bus updates.
  - **New Fast Combo Router (`server/ai/comboRouter.ts`):** Single-pass direct dispatch (`< 1ms` planning): optional OmniRoute gateway (SSRF-validated: `https:` remotely, loopback allowed only when `ALLOW_LOCAL_AI=true`, cloud metadata always blocked) → healthy round-robin NVIDIA NIM keys → fast fallback model chain (`nemotron-3.5-lightning-30b-a3b` → `nemotron-3-nano-omni-30b-a3b-reasoning` → `gemma-3-12b-it`). Each hop creates a **fresh per-attempt abort controller** (`12s` TTFB fast / `18s` reasoning / `20s` idle) so a stalled key never poisons backup keys. Added SHA-256 hashed cooldowns and concurrent `probeComboHealth()` testing.
  - **Server Rewiring (`server/agentService.ts`, `server.ts`, `.env.example`):** Rewired `executeWithRouting`, `runByokTurnStream`, `testProviderConnection`, `testByokProviderConnection`, and `/api/agent/route-preview` directly to `comboRouter.ts` (building the compact system prompt once per turn). Added authenticated `GET/POST /api/agent/routing/config` and `OMNIROUTE_BASE_URL` / `OMNIROUTE_API_KEY` / `OMNIROUTE_MODEL` env placeholders.
  - **PC-to-Phone Key Sync (`server/pilot/pilotRouter.ts`, `src/context/PilotContext.tsx`):** Added owner-scoped, rate-limited `pilot:keys_sync` and `pilot:keys_request` WebSocket relay events guarded by strict `RoutingKeySyncSchema` (only NVIDIA & OmniRoute routing keys allowed — personal integration secrets rejected).
  - **UI (`src/components/intelligence/HubModelLibrary.tsx`, `src/views/IntelligenceView.tsx`, `src/lib/ai/aiApiClient.ts`):** Added the **Fast Combo Router · heimdal-free** card preserving v2.8.1 glassmorphism, failover order indicator, parallel probe latency badges, optional OmniRoute Gateway URL/alias/key form, and **Sync to Devices** / **Pull Keys** controls.
  - **Tests & Docs:** Added `src/__tests__/comboRouter.test.ts`, updated `src/__tests__/multiModelAi.test.ts` to match the NVIDIA-only combo router contract, preserved `CUSTOM_AI_BASE_URL` health checks and 404 model unavailability tracking in `server/agentService.ts`, and synced `src/data/releaseNotes.ts` to `2.9.0`.
- **Manual Follow-Ups Required:**
  - Push `v2.9.0` to `main` and re-run **Deploy Heimdal Backend (AWS eu-north-1)** so CloudFront/ECS runs the rebuilt combo router and PC-to-phone key sync relay. Optionally set `OMNIROUTE_BASE_URL` / `OMNIROUTE_API_KEY` / `OMNIROUTE_MODEL` if using an external OmniRoute server.
- **Verification:** `npx vitest run` passed (17 test files, 98/98 tests); `compile_applet` (`vite build`) succeeded; `lint_applet` (`tsc --noEmit`) passed with 0 errors.

---

### v2.8.1 — 2026-12-29 — iOS 18 Frosted Glassmorphism for Light Mode Panels & Buttons
- **Author:** AI Coding Agent
- **User Request:** Use iOS 18 style iPhone glassmorphism for Light Mode panels and buttons.
- **Changes Made:**
  - **`src/index.css`:** Upgraded Light Mode (`:root` / `html:not(.dark)`) panels, sticky chrome, tinted cards (`cyan`, `emerald`, `amber`, `violet`, `rose`, `slate`), modals, inputs, and all button variants to translucent iOS 18 frosted glass with multi-stop milky gradients, deeper `backdrop-filter` blur/saturation (`20px–40px`, `170%–200%`), bright white specular rim highlights, hairline outer contrast rings, soft layered depth shadows, and spring-like `active:scale(0.97)` feedback. Kept `--heimdal-outline-variant` crisp (`rgba(15, 40, 72, 0.13)`) and `--heimdal-surface-highest` subtly tinted for legible internal dividers and switch tracks. Dark Mode and God Mode remain untouched.
  - **`src/components/ConstellationBackground.tsx`:** Lightened the Light Mode daylight veil (`0.30 -> 0.20 -> 0.16 -> 0.34`) so the sunrise mountain hues refract warmly behind translucent glass panels while preserving strong foreground ink contrast (`#0B192C` / `#223752`).
  - Synced `src/data/releaseNotes.ts` to `2.8.1`.
- **Manual Follow-Ups Required:**
  - Push `v2.8.1` to `main` for GitHub Pages deployment. No Android APK / Windows EXE rebuild or backend redeploy required.
- **Verification:** `lint_applet` (`tsc --noEmit`) passed with 0 errors; `compile_applet` (`vite build`) succeeded; `npx vitest run` passed (16 test files, 94/94 tests).

---

### v2.8.0 — 2026-12-29 — Horizon Light Theme, Constant Header Bar & Contextual Subsection Sidebar
- **Author:** AI Coding Agent
- **User Request:** Redesign themes and layout across all screens using the uploaded sunrise mountain image and color tone for Light Mode; move the primary sidebar into a constant header bar across all screens; repurpose the sidebar to show subsections and minor settings/tweaks for each section.
- **Changes Made:**
  - **Light Mode Asset (`public/assets/aistudio/light_horizon_sedona.jpg`):** Created a cropped, web-optimized 2560×1133 JPEG (`616 KB`) from the uploaded `public/assets/aistudio/image_43d75bbd.png` (removing the white bottom margin cleanly while preserving the original upload).
  - **Themes (`src/index.css`, `src/components/ConstellationBackground.tsx`, `src/context/HeimdalV2Context.tsx`):**
    - Redesigned Light Mode (`:root`) around the photograph's cerulean sky blue primary (`#0B5CA8`), sunlit copper-amber accent (`#C95B14`), airy snow-cloud frosted glass, and deep indigo-slate ink (`#0D1B2F`), with a measured daylight frost veil over the mountain backdrop for strong contrast.
    - Harmonized Dark Mode (`html.dark` — Alpine Night deep cobalt-slate + `#38BDF8` sky primary + `#F59E0B` warm amber accent) and God Mode (`html.dark.god-mode`) glass tokens and borders, and synced `<meta name="theme-color">`.
  - **Shared Section Navigation (`src/context/SectionNavContext.tsx`):** Added lightweight context managing active subsections across all views, shared `briefingPeriod`, and scroll-anchor nonces for Command Center and Remote Desktop.
  - **Constant Header Bar (`src/components/TopBar.tsx`, `src/App.tsx`):** Rebuilt `TopBar` into a full-width sticky two-row desktop header bar (Row 1: Brand, Search/Capture, Theme Switch, Utilities, Account; Row 2: Constant primary section links across all screens with underline active states and unboxed count numerals; `data-tour="sidebar-nav"` preserved). Mobile keeps a compact single top bar + `MobileNavBar`.
  - **Contextual Section Sidebar (`src/components/Sidebar.tsx`):** Repurposed the collapsible desktop sidebar (sticky below the header bar) to show the active section's live subsections plus tailored minor settings/tweaks (Focus Lock, Auto Briefings, Briefing Window, Context Drawer toggle, AI Permission L1–L4, Timezone, Currency, Theme switcher, Focus Target progress, and quick actions).
  - **View Wiring:** Wired `CommandCenterView.tsx`, `IntelligenceView.tsx`, `SettingsView.tsx`, `ProductivityView.tsx`, `KnowledgeView.tsx`, `VenturesMetricsView.tsx`, `ClientPipelineView.tsx`, `FinanceView.tsx`, `AcademicUnitsView.tsx`, `PersonalWellnessView.tsx`, `AutomationsView.tsx`, `AnalyticsView.tsx`, and `RemoteDesktopView.tsx` to `useSectionNav()`, hiding duplicate inline tab bars on `lg+` desktop while keeping them accessible on mobile/tablet.
  - Excluded raw `image_43d75bbd.png` (23 MB) from Workbox precaching in `vite.config.ts` via `workbox.globIgnores` while keeping the original file on disk and serving the cropped `light_horizon_sedona.jpg`.
  - Guarded `RemoteDesktopView.tsx` subsection scroll effect with a mount ref so initial load stays at the top of the page.
  - Synced `src/data/releaseNotes.ts` to `2.8.0`.
- **Manual Follow-Ups Required:**
  - Push `v2.8.0` to `main` so GitHub Pages updates the live web build. No Android APK / Windows EXE rebuild or backend deploy is required.
- **Verification:** `lint_applet` (`tsc --noEmit`) passed with 0 errors; `compile_applet` (`vite build`) succeeded; `npx vitest run` passed (16 test files, 94/94 tests).

---

### v2.7.14 — 2026-12-29 — NVIDIA NIM Timeout Root-Cause Fix, Lean Prompts & Faster Latency-Aware Routing
- **Author:** AI Coding Agent
- **User Request:** Find and fix the root cause of `nvidia request timed out before completing.` when chatting with detected NVIDIA NIM models (`moonshotai/kimi-k3.1-pro`, `google/gemma-3-4b-it`, `minimaxai/minimax-m3.1-flash`), explain why models weren't responding, and make routing faster.
- **Root Causes Found:**
  1. `buildAgentSystemInstruction()` serialized up to **32KB** of full workspace snapshot JSON on every single turn (even a bare `"HI"` in text-only BYOK chat where `supportsTools: false`), and `IntelligenceView.tsx` sent up to 24 history messages per turn, causing massive Time-To-First-Token (TTFT) delays on shared/free-tier NVIDIA NIM queues.
  2. `openAiCompatibleProvider.ts` unconditionally sent `stream_options: { include_usage: true }` (which can stall/misbehave on NVIDIA NIM gateways), omitted `Accept: text/event-stream` / `Accept: application/json`, hardcoded `max_tokens: 4096`, ignored `delta.reasoning`, silently buffered `delta.reasoning_content` with zero user feedback, and used a rigid single `45_000ms` total timeout (and did not handle non-SSE `application/json` responses on `stream: true`).
  3. `fallbackPolicy.ts` retried `timeout` errors on the same stalled model after 350ms (doubling wait time to ~90s), and `modelRouter.ts` / `quotaManager.ts` had only a weak `-15` provider-level latency penalty with no per-model latency or timeout cooldown tracking.
  4. `modelDiscovery.ts` ranked heavily congested third-party NIM endpoints (`kimi-k3.1-pro`, `minimax-m3.1-flash`, `gemma-3-4b-it`) alongside fast native Nemotron models, and `HubChatMenu.tsx` gave no elapsed timer, thinking status, or one-click fast-model fallback button on timeouts.
- **Changes Made:**
  - **`server/ai/providers/adapterTypes.ts`:** Added `onStatus` to `ProviderInvokeContext` and added `createIdleAbortController()` for two-stage TTFB + sliding stream idle timeouts.
  - **`server/ai/providerErrors.ts`:** Included exact `modelId` and phase details in normalized timeout messages instead of vague generic text.
  - **`server/ai/providers/openAiCompatibleProvider.ts`:** Added `Accept: text/event-stream` / `Accept: application/json` headers; omitted `stream_options` for `nvidia` (relying on token estimation fallback); scaled `max_tokens` from `reasoningDepth` (`1024` / `2048` / `4096`); replaced fixed 45s timeout with two-stage TTFB (`25s`, `35s` for reasoning) + `25s` sliding idle timeout; checked `idleControl.didTimeout()` after `readSseLines`; added non-SSE `application/json` fallback handling when streaming; supported `delta.reasoning` and emitted throttled `"is thinking..."` status updates.
  - **`server/agentTools.ts`:** Added `isConversationalPrompt()` and compact mode to `buildAgentSystemInstruction()` so short conversational turns omit the 32KB snapshot (and text-only turns omit tool-calling instructions and cap workspace snapshots at 10KB).
  - **`server/ai/fallbackPolicy.ts`:** Stopped retrying `timeout` errors on the same stalled model so failover happens immediately.
  - **`server/ai/quotaManager.ts` & `server/ai/modelRouter.ts`:** Added per-model latency sampling and timeout cooldown tracking (`recordModelSuccess`, `recordModelTimeout`, `getModelAverageLatencyMs`, `isModelCoolingDown`), strengthened latency weighting (`+12` fast bonus, up to `-40` slow penalty, `-60` timeout cooldown penalty), and matched `lightning` in fast profile scoring.
  - **`server/ai/modelDiscovery.ts`:** Prioritized fast native NVIDIA NIM models (`nemotron-3.5-lightning`, `nemotron-3-nano-omni`, `gemma-3-12b`) ahead of congested third-party models and added speed tier hints.
  - **`server/agentService.ts` & `server.ts`:** Added `getSuggestedFastModel()`, trimmed BYOK history to 16 messages, recorded BYOK model latency/timeouts in memory, forwarded `event: status` SSE updates, and included `suggestedModel` on timeout error events.
  - **`src/lib/ai/aiApiClient.ts`, `src/views/IntelligenceView.tsx`, `src/components/intelligence/HubChatMenu.tsx`:** Added `StreamApiError` + `onStatus` handling, trimmed client history from 24 to 16, showed live connecting/thinking status with elapsed seconds before the first token, and added a one-click fast-model fallback button (`Try nemotron-3.5-lightning-30b-a3b`) on timeout errors.
  - **`src/__tests__/multiModelAi.test.ts`:** Added targeted tests for compact prompt sizing, NVIDIA `Accept` / omitted `stream_options` / `max_tokens` / `reasoning` status, non-SSE JSON fallback, timeout retry skip, and latency-aware routing.
  - Synced `src/data/releaseNotes.ts` to `2.7.14`.
- **Manual Follow-Ups Required:**
  - Push `v2.7.14` to `main` and re-run **Deploy Heimdal Backend (AWS eu-north-1)** so CloudFront/ECS receives the updated backend streaming, compact prompt, and routing fixes. No Android APK rebuild is required.
- **Verification:** `npx vitest run`, `compile_applet`, `lint_applet`, `restart_dev_server`, and live `curl` health check (`2.7.14`).

---

### v2.7.13 — 2026-12-28 — Root-Cause CORS/Error Fixes, Live NVIDIA Models & Auto Per-Key Model Detection
- **Author:** AI Coding Agent
- **User Request:**
  1. Find and fix the root cause of `Unable to reach Pilot server (Failed to fetch (d1fb5b3xc1e186.cloudfront.net))` and `Failed to fetch (d1fb5b3xc1e186.cloudfront.net)` on AI chat (real fixes, not patches).
  2. Automatically detect available models per API key and present a selectable list to choose from.
- **Root Causes Found (Verified Live):**
  1. `server.ts` mounted `express.json({ limit: '25mb' })` **before** the `/api` CORS middleware and had no JSON error handler for `/api`, so any `400` JSON parse error or `413` payload-too-large response returned bare HTML with **zero** `Access-Control-Allow-Origin` header, which browsers surface as `TypeError: Failed to fetch (d1fb5b3xc1e186.cloudfront.net)`.
  2. `parseAllowedOrigins()` did not normalize entries via `new URL(entry).origin`, `/api` responses lacked a default `Cache-Control: no-store` header behind CloudFront, and AWS stack defaults in `infra/aws/heimdal-backend.yaml` / `.github/workflows/deploy-aws-backend.yml` only listed `https://trippleaisysytems.github.io` (blocking Android WebView `https://localhost` with `403`).
  3. Both static NVIDIA NIM models in `src/lib/agentProviders.ts` were retired on live NVIDIA NIM: `meta/llama-3.3-70b-instruct` returned HTTP `410 Gone` and `deepseek-ai/deepseek-r1` returned HTTP `404 Not Found`.
  4. Live model discovery previously only ran behind the authenticated `POST /api/agent/catalog/refresh` endpoint (hidden when signed out or with an expired session), with no isolated BYOK model discovery route or automatic detection on key save/load.
- **Changes Made:**
  - **`server.ts`:** Moved `/api` CORS + `Vary: Origin` + `Cache-Control: no-store` + `Access-Control-Expose-Headers: Retry-After` middleware **before** `express.json()`; normalized `ALLOWED_ORIGIN` entries via `new URL(trimmed).origin.toLowerCase()` (still strictly disallowing `*`); added a 4-arg `/api` JSON error handler covering `400` malformed JSON, `413` oversized payload, and `500` errors with CORS headers; added isolated rate-limited `POST /api/agent/byok/models` route.
  - **`infra/aws/heimdal-backend.yaml` & `.github/workflows/deploy-aws-backend.yml`:** Updated default `AllowedOrigin` to `https://trippleaisysytems.github.io,https://localhost` (eu-north-1 compliant).
  - **`server/ai/modelDiscovery.ts`:** Filtered out additional non-chat NVIDIA utility models (`nvclip`, `synthetic-video-detector`, `gliner`, `decider`, `decision`, `ising-calibration`), updated ranking for current live chat/reasoning families, and added `discoverModelsForByok()` (reusing `validateOllamaEndpointUrl` safety checks on `ollama`/`custom` endpoints and never touching server `process.env` keys).
  - **`src/lib/agentProviders.ts`:** Replaced retired NVIDIA defaults (`meta/llama-3.3-70b-instruct`, `deepseek-ai/deepseek-r1`) with live verified models (`nvidia/nemotron-3-ultra-550b-a55b`, `nvidia/nemotron-3.5-lightning-30b-a3b`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `qwen/qwen4-35b-a3b`, `moonshotai/kimi-k3.1-pro`, `google/gemma-3-12b-it`).
  - **`src/lib/ai/aiApiClient.ts`:** Added `describeNetworkError()` for actionable offline/connection messaging and `discoverByokModels()` client helper.
  - **`src/lib/ai/intelligenceHubLogic.ts`:** Added `discoveredModelsByProvider` preference and `modelsSource` (`live_key` / `server_catalog` / `default`) to `buildModelLibraryCatalog()`.
  - **`src/views/IntelligenceView.tsx` & `src/components/intelligence/HubModelLibrary.tsx`:** Cached discovered models in `localStorage` (`heimdal_discovered_models_v1`), auto-triggered discovery on key save and stale mount (works even when cloud session is expired or in BYOK mode), auto-healed retired/unavailable active models to the first live detected model, enabled `Sync Live Models` when any local key is saved, added `Detect Models` buttons, and rendered an inline selectable model list right inside the credential card.
  - **`src/__tests__/intelligenceHubApi.test.ts` & `src/lib/ai/intelligenceHubLogic.test.ts`:** Added tests for CORS JSON error responses, `Cache-Control: no-store`, isolated `POST /api/agent/byok/models`, metadata URL blocking, and `discoveredModelsByProvider` precedence.
  - Synced `src/data/releaseNotes.ts` to `2.7.13`.
- **Manual Follow-Ups Required:**
  - Push `v2.7.13` to `main` AND re-run **Deploy Heimdal Backend (AWS eu-north-1)** so CloudFront/ECS receives the CORS/error-handler, origin default, and `/api/agent/byok/models` updates. No Android APK rebuild is required.
- **Verification:** `npx vitest run`, `compile_applet`, `lint_applet`, `restart_dev_server`, and live `curl` checks verifying `GET /api/health` (`2.7.13`), CORS JSON `400` on malformed JSON, `POST /api/agent/byok/models`, and live NVIDIA NIM model validity.

---

### v2.7.12 — 2026-12-27 — Fix AI Stream Empty Response, Key Sync Feedback & Dark/Light Aurora Themes
- **Author:** AI Coding Agent
- **User Request:** Fix the errors shown in screenshots (`Stream ended without a final response.` on `deepseek-ai/deepseek-r1` and `Cloud sync skipped: Invalid or expired session token. Please sign in again.` mixed into the green saved notice), and add more color and aura to Dark and Light themes.
- **Root Causes Found:**
  1. `server.ts` registered `req.on('close', ...)` on `POST /api/agent/byok/stream`, `POST /api/agent/stream`, and `POST /api/agent/compare`. On Node.js 18+, `req.on('close')` fires immediately once the JSON body finishes being read (`express.json()`), setting `clientClosed = true`, aborting the upstream AI call, silently dropping all SSE events, and closing the HTTP 200 stream with `Content-Length: 0` (reproduced via `curl`).
  2. `streamByokAgentTurn()` in `src/lib/ai/aiApiClient.ts` did not pass `apiBaseUrl` to `resolveAgentApiUrl`, and neither `streamByokAgentTurn` nor `streamAgentTurn` flushed trailing SSE data remaining in `buffer` after `reader.read()` returned `done`.
  3. `openAiCompatibleProvider.ts` ignored `delta.reasoning_content` / `message.reasoning_content` emitted by reasoning models such as `deepseek-ai/deepseek-r1`, and returned silent empty strings when no final content chunk arrived.
  4. `IntelligenceView.tsx` omitted `savePersistedPluggedKeys()` when clearing a key or saving connection-test results, and combined the local-save success message and expired-session cloud-sync warning into one green line in `HubModelLibrary.tsx`.
  5. Both Light and Dark themes in `ConstellationBackground.tsx` and `src/index.css` used flat, low-chroma backdrops and high-opacity cards with minimal ambient glow.
- **Changes Made:**
  - **`server.ts`:** Switched `req.on('close')` → `res.on('close')` on `POST /api/agent/byok/stream`, `POST /api/agent/stream`, and `POST /api/agent/compare`; added `X-Accel-Buffering: no`, `res.flushHeaders?.()`, initial `: connected` SSE comment, and 15-second `: keepalive` heartbeats cleared in `finally`.
  - **`server/ai/providers/openAiCompatibleProvider.ts`:** Added `reasoning_content` accumulation fallback when `content` is empty on both `generate()` and `stream()`, and raised a clear retryable error instead of returning an empty response when both text and tool calls are empty.
  - **`src/lib/ai/aiApiClient.ts` & `src/lib/aiOrchestratorClient.ts`:** Added `apiBaseUrl` forwarding in `streamByokAgentTurn`, ignored SSE comment lines (`:`), and flushed trailing buffered SSE lines/frames on stream end in both clients.
  - **`src/views/IntelligenceView.tsx` & `src/components/intelligence/HubModelLibrary.tsx`:** Passed `apiBaseUrl` into `streamByokAgentTurn`, persisted key clears and connection test outcomes via `savePersistedPluggedKeys()`, and rendered the green local-save confirmation separately from the amber cloud-sync warning.
  - **`src/components/ConstellationBackground.tsx` & `src/index.css`:** Added vibrant, compositor-only drifting multi-hue aurora orbs (sky, indigo, emerald, rose/amber) to both Light and Dark themes (respecting `prefers-reduced-motion: reduce`), enriched God Mode's ambient aura veil, tuned translucent frosted-glass tokens (`rgba` surfaces, tinted hairlines, hue-matched card shadows, gradient primary button glow) while maintaining WCAG AA text contrast and Tailwind v4 `@custom-variant dark`.
  - Synced `src/data/releaseNotes.ts` to `2.7.12`.
- **Manual Follow-Ups Required:**
  - Push `v2.7.12` to `main` so GitHub Pages and AWS ECS deploy the streaming and theme fixes. No Android APK rebuild is required for these web/server changes. Sign out and back in once if an existing session token has expired so account cloud sync resumes (local keys continue working immediately).
- **Verification:** Relevant Vitest suites, `compile_applet`, `lint_applet`, `restart_dev_server`, and live `curl` check against `POST /api/agent/byok/stream` confirming SSE `event: error` is delivered instead of `Content-Length: 0`.

---

### v2.7.11 — 2026-12-27 — Fix Pilot Sync Error & WebSocket Reconnect Loop
- **Author:** AI Coding Agent
- **User Request:** User reported `FIX SYNC ERROR` with a screenshot showing `Ready · Reconnecting...`, `Connect API key`, and the amber banner `Pilot server sync unavailable. Local platform actions still work.` with `Retry Sync`.
- **Root Causes Found:**
  1. `PilotContext.tsx` included `[applyIncomingPlatformAction, isAuthenticated, refreshSync, workspace]` in its WebSocket `useEffect` dependency array; because `workspace` and `v2` change object identity on every state update (toasts, sync, focus changes), the WebSocket continuously tore down, reconnected, and re-fired `/api/pilot/sync` and `/api/agent/live/ticket`.
  2. `POST /api/agent/live/ticket` in `server.ts` shared `testLimiter` (20 req/min/user) with provider connection tests, so reconnect bursts rapidly hit HTTP `429`.
  3. `buildPilotWsUrl()` in `src/lib/pilot/pilotApiClient.ts` hardcoded `window.location.host` and ignored `VITE_AGENT_API_BASE` / `apiBaseUrl`, breaking WebSocket connections when the frontend is served from a static host.
  4. `fetchPilotSync()` swallowed all HTTP/network errors and returned `null`, masking actionable causes behind a generic `"Pilot server sync unavailable..."` message, and `sync:snapshot` did not clear `syncError` or `reconnecting`.
- **Changes Made:**
  - **`src/lib/pilot/pilotApiClient.ts`:** Imported `resolveAgentWsUrl`, added `PilotSyncResult` / `fetchPilotSyncDetailed(apiBaseUrl?)` returning exact HTTP status (`401`/`403`/`404`/`429`/`503`), `code`, and actionable error messages (keeping `fetchPilotSync` backwards-compatible), added `PilotWsTicketResult` / `requestPilotWsTicketDetailed(apiBaseUrl?)` (sends `body: '{}'` and respects `apiBaseUrl`), and updated `buildPilotWsUrl(ticket, apiBaseUrl?)` to use `resolveAgentWsUrl`.
  - **`src/context/PilotContext.tsx`:** Moved `workspace.pushToast`, `applyIncomingPlatformAction`, and `refreshSync` into refs, added `syncInFlightRef` to deduplicate concurrent sync calls, narrowed the WebSocket `useEffect` dependency array to `[apiBaseUrl, isAuthenticated]` to stop the teardown/reconnect loop, added deduplicated `scheduleReconnect(delayMs?)` exponential backoff (stopping aggressive loops on `401`/`403`/`404`, backing off `15s` on `429` and `20s` on `503`), surfaced real error messages in `syncError`, and cleared `syncError`/`reconnecting` on `sync:snapshot`.
  - **`server.ts`:** Added dedicated `wsTicketLimiter = createDualRateLimiter(60, 120, 60_000)` inside `buildHeimdalApp` and switched `POST /api/agent/live/ticket` off `testLimiter` so WebSocket reconnects do not collide with provider test-connection limits.
  - Synced `src/data/releaseNotes.ts` to `2.7.11`.
- **Manual Follow-Ups Required:**
  - Push `v2.7.11` to `main` so GitHub Pages and AWS ECS deploy the fix. No native Android APK rebuild is required for these web/server changes. Ensure `NVIDIA_API_KEY` is configured in AWS Secrets Manager (`heimdal/prod/env`) or saved locally in **Models & Keys** to clear the `(No Key)` / `Connect API key` indicator shown in the UI.
- **Verification:** Relevant Vitest suites, `compile_applet`, `lint_applet`, and dev server restart health check executed after edits.

---

### v2.7.10 — 2026-12-27 — Focus Mode Task Clearing, Persistent API Keys & NVIDIA-Only Active Models
- **Author:** AI Coding Agent
- **User Request:**
  1. Ticking off a task should make it disappear from Focus Mode.
  2. API keys should stay saved instead of resetting to "No Key" or failing with `Invalid or expired session token. Please sign in again.`
  3. Remove all AI models apart from NVIDIA from active pickers and place them in a Coming Soon section in Settings.
- **Root Causes Found:**
  1. `TunnelVisionModal.tsx` and `FocusLockHeroCard.tsx` rendered completed checklist items inline with strikethrough instead of filtering them out, and `TunnelVisionModal.tsx` fell back to `rankedTasks[0]` even when all priority tasks were completed.
  2. `IntelligenceView.tsx` stored plugged-in BYOK keys only in `window.sessionStorage` (cleared on tab close / APK restart); `authorizedAgentFetch` in `src/lib/ai/aiApiClient.ts` did not attempt a Supabase session refresh and retry on HTTP `401`; and `server/ai/authMiddleware.ts` lacked a `SUPABASE_ANON_KEY` fallback and returned `invalid_token` even when backend Supabase verification env vars were missing.
  3. Active UI pickers (`IntelligenceView.tsx`, `HubChatMenu.tsx`, `HubModelLibrary.tsx`, `SettingsModal.tsx`, `ProviderConnectionsPanel.tsx`) exposed every provider in `AGENT_PROVIDERS` equally, and `SettingsView.tsx` hid `ProviderConnectionsPanel` whenever the live server catalog was empty.
- **Changes Made:**
  - **Focus Mode (`src/components/TunnelVisionModal.tsx`, `src/components/command-center/FocusLockHeroCard.tsx`):** Filtered out completed Venture tasks, Course assignments/deliverables, focused Academic Deliverables, Client deliverables/tasks, and Priority Task subtasks so ticked items disappear immediately from Focus Mode checklists (with accurate completion progress bars preserved and clean completion states). Hidden completed Priority Tasks in `FocusLockHeroCard` when `focusLockActive` is enabled. Removed the `rankedTasks[0]` fallback in `TunnelVisionModal.tsx`.
  - **API Key Persistence & Auth Refresh (`src/lib/ai/aiApiClient.ts`, `server/ai/authMiddleware.ts`, `src/views/IntelligenceView.tsx`, `src/components/intelligence/HubModelLibrary.tsx`):**
    - Added deduplicated single-retry `supabase.auth.refreshSession()` on HTTP `401` inside `authorizedAgentFetch`.
    - Added `process.env.SUPABASE_ANON_KEY` fallback and `isSupabaseAuthConfigured()` in `server/ai/authMiddleware.ts` returning HTTP `503` (`auth_not_configured`) when default backend verifier env vars are missing instead of a misleading `invalid_token`.
    - Migrated client BYOK persistence in `IntelligenceView.tsx` from `sessionStorage` to `localStorage` (`heimdal_byok_keys_v1`, auto-migrating legacy `sessionStorage` entries and cleared automatically by `purgeAllHeimdalBrowserData` on account deletion/erasure). Saved keys stay usable on-device immediately even if cloud sync returns `401`/`503`, with clear save status feedback in `HubModelLibrary.tsx`.
  - **NVIDIA-Only Active Models & Coming Soon (`src/lib/agentProviders.ts`, `src/views/IntelligenceView.tsx`, `src/components/intelligence/HubModelLibrary.tsx`, `src/components/SettingsModal.tsx`, `src/components/intelligence/ProviderConnectionsPanel.tsx`, `src/views/SettingsView.tsx`):**
    - Exported `ACTIVE_PROVIDER_IDS` (`['nvidia']`), `isProviderActive`, `getActiveAgentProviders`, and `getComingSoonAgentProviders` without mutating `AGENT_PROVIDERS` or `DEFAULT_AGENT_SETTINGS` (preserving backend routing and tests).
    - Restricted active selectors in Intelligence Hub, Chat model picker, Model Library, Settings Modal, and Settings AI & Providers tab to **NVIDIA NIM** only, coercing saved non-active providers to NVIDIA NIM in UI display.
    - Added a dedicated read-only **Coming Soon** section listing all other providers in Settings → **AI & Providers** (always rendered even when offline/guest) and in `SettingsModal.tsx`.
  - Synced `src/data/releaseNotes.ts` to `2.7.10`.
- **Manual Follow-Ups Required:**
  - Push `v2.7.10` to `main` so GitHub Pages and AWS ECS update live. Setting `NVIDIA_API_KEY` (and optional `NVIDIA_API_KEY_2` / `NVIDIA_API_KEY_3`) in AWS Secrets Manager (`heimdal/prod/env`) keeps the backend key active for all signed-in sessions. No native Kotlin rebuild is required for these web/UI changes.
- **Verification:** Relevant Vitest suites, `compile_applet`, and `lint_applet` executed after edits.

---

### v2.7.9 — 2026-12-27 — Fix Android APK Unexpected Logouts (Keystore Auth Vault & Refresh Races)
- **Author:** AI Coding Agent
- **User Request:** User reported the Android APK still kept logging them out unexpectedly.
- **Root Causes Found:**
  1. Android WebView only flushed cookies (`CookieManager.flush()`), not Supabase's `localStorage`/`IndexedDB` auth session, so renderer kills, storage cleaners, or WebView eviction could wipe the session.
  2. `src/main.tsx` forced `window.location.reload()` on every service worker `controllerchange` inside the APK, which could abort an in-flight Supabase `/token?grant_type=refresh_token` rotation after the server invalidated the old token (causing `already used` logouts).
  3. `AuthContext.tsx` redundantly called `startAutoRefresh()` / `stopAutoRefresh()` on `focus`/`pageshow`/`visibilitychange` alongside `@supabase/supabase-js`'s built-in visibility handler, triggering burst refresh ticks on Android WebView resume, and cleared sessions on permanent refresh errors without checking whether storage still held an unexpired access token.
  4. `MainActivity.kt` cold-start `onCreate` called `loadHeimdalOnline()`/`restoreState()` immediately after `handleIncomingIntent()` queued an OAuth callback URL (`heimdal://auth-callback`), causing a double-load race; `onReceivedError` could also replace a live SPA with `offline.html` during brief radio switches.
- **Changes Made:**
  - Created `android/app/src/main/java/com/trippleaisystems/heimdal/AuthVaultStore.kt` (Android Keystore `AES/GCM/NoPadding` 256-bit encrypted `SharedPreferences` with synchronous `.commit()`, strict auth-key allowlist, and zero extra Gradle dependencies).
  - Exposed `getAuthItem`, `setAuthItem`, and `removeAuthItem` in `HeimdalNativeBridge.kt`, added `-keep` rule in `android/app/proguard-rules.pro`, and typed them in `src/lib/androidBridge.ts`.
  - Updated `MainActivity.kt` so `handleIncomingIntent`/`dispatchDeepLinkFromUri` return `Boolean` (preventing double-load on OAuth cold start) and `onReceivedError` only falls back to `offline.html` before the app has loaded (`!pageLoadedOnce`).
  - Upgraded `src/lib/authStorage.ts` to quad-backed storage (`localStorage` + Android Keystore `AuthVault` + memory + `IndexedDB`) with automatic migration backfill, eviction recovery, stale `localStorage` healing (prefers higher `expires_at`), and full 4-layer deletion on explicit sign-out.
  - Updated `src/main.tsx` to skip forced mid-session SW `controllerchange` reloads inside the Android APK WebView (new SW applies on next cold start).
  - Updated `src/context/AuthContext.tsx` to remove redundant `startAutoRefresh`/`stopAutoRefresh` churn, deduplicate concurrent resume checks, and preserve unexpired stored sessions during refresh-error races.
  - Added unit tests in `src/__tests__/authStorage.test.ts`.
  - Synced `src/data/releaseNotes.ts` to `2.7.9`.
- **Manual Follow-Ups Required:**
  - Push `v2.7.9` to `main` so **Deploy HEIMDAL to GitHub Pages** updates the live web bundle, AND run/install the rebuilt **Android APK** from **Build Heimdal Android APK** (`build-android-apk.yml`) to activate the native Keystore auth vault and `MainActivity` OAuth/offline fixes.
- **Verification:** `npx vitest run src/__tests__/authStorage.test.ts src/__tests__/androidBridge.test.ts src/__tests__/persistence.unit.test.ts`, `compile_applet`, and `lint_applet` run post-edit.

---

### v2.7.8 — 2026-12-27 — Multi-Key NVIDIA NIM Backup Pool & Rate-Limit Failover
- **Author:** AI Coding Agent
- **User Request:** Support 3 NVIDIA API keys with automatic backup failover when rate limits are hit.
- **Changes Made:**
  - Created `server/ai/nvidiaKeyPool.ts` collecting deduplicated keys from `NVIDIA_API_KEY`, `NVIDIA_API_KEY_2`, `NVIDIA_API_KEY_3`, `NVIDIA_API_KEYS`, or comma-separated overrides/BYOK entries. Tracks per-key cooldowns by SHA-256 hash (no plaintext secrets stored in cooldown map), round-robins healthy keys, and skips cooling-down keys.
  - Updated `server/ai/providers/openAiCompatibleProvider.ts` (`generate`, `stream` strictly before emitting deltas, and `healthCheck` reporting `healthy/total backup keys healthy`) to rotate NVIDIA keys automatically on `rate_limited`, `quota_exhausted`, or `auth_failed`.
  - Updated `server/ai/modelDiscovery.ts` (`refreshNvidiaCatalog`) and `server/ai/providerRegistry.ts` (`hasAnyNvidiaApiKey`) to use the pool.
  - Added `NVIDIA_API_KEY_2=` and `NVIDIA_API_KEY_3=` to `.env.example`.
  - Added unit tests in `src/__tests__/nvidiaKeyPool.test.ts`.
  - Synced `src/data/releaseNotes.ts` to `2.7.8`.
- **Manual Follow-Ups Required:**
  - Add `NVIDIA_API_KEY`, `NVIDIA_API_KEY_2`, and `NVIDIA_API_KEY_3` to AWS Secrets Manager (`heimdal/prod/env` in `eu-north-1`), push `v2.7.8` to `main`, and re-run **Deploy Heimdal Backend (AWS eu-north-1)**.
- **Verification:** `npx vitest run src/__tests__/nvidiaKeyPool.test.ts src/__tests__/multiModelAi.test.ts src/__tests__/apiEndpointsAndRouting.test.ts`, `compile_applet`, and `lint_applet` run post-edit.

---

### v2.7.7 — 2026-12-27 — NVIDIA NIM Live Model Discovery & Compatibility Fixes
- **Author:** AI Coding Agent
- **User Request:** User wants to use `NVIDIA_API_KEY` on AWS (`heimdal/prod/env`) and reported NVIDIA NIM currently does not work in the app.
- **Root Causes Found:**
  1. `Auto Free` intentionally excludes `free_limited` providers (including `nvidia`, enforced by `src/__tests__/multiModelAi.test.ts`), so users must select **Manual → NVIDIA NIM** (or enable **Allow Paid / Credits Fallback**).
  2. `nvidia` was missing from live model discovery (`DISCOVERY_SUPPORTED_PROVIDERS`), leaving only two static model IDs that may be deprecated/gated on a given NVIDIA account.
  3. `openAiCompatibleProvider.ts` only retried `tools` / `stream_options` removal on HTTP `400` (not `422`), used a tight `15s` `healthCheck` timeout for cold-start NIM endpoints, and sent `max_tokens: 16` + `temperature: 0` for reasoning models like DeepSeek R1.
- **Changes Made:**
  - Added `refreshNvidiaCatalog` in `server/ai/modelDiscovery.ts` calling `https://integrate.api.nvidia.com/v1/models` (filters non-chat models, keeps `freeTierStatus: 'free_limited'`).
  - Added `'nvidia'` to `DISCOVERY_SUPPORTED_PROVIDERS` in `server/ai/providerRegistry.ts`.
  - Updated `server/ai/providers/openAiCompatibleProvider.ts` to retry unsupported `tools`/`stream_options` on `400 || 422`, raise `nvidia` healthCheck timeout to `30_000ms`, bump reasoning model healthCheck `max_tokens` to `128` without forcing `temperature: 0`, and surface actionable `404`/`410` Public API Endpoints guidance.
  - Synced `src/data/releaseNotes.ts` to `2.7.7`.
- **Verification:** `npx vitest run src/__tests__/multiModelAi.test.ts src/__tests__/apiEndpointsAndRouting.test.ts`, `compile_applet`, and `lint_applet` run post-edit.

---

### v2.7.6 — 2026-12-27 — Fix Rolldown Native Binding in Docker (`node:22-bookworm-slim`)
- **Author:** AI Coding Agent
- **User Request:** Docker `npm install` fallback succeeded in both stages, but `vite build` (Vite 8 / Rolldown) failed inside `node:22-alpine` with missing optional native binding `@rolldown/binding-linux-x64-musl` (`npm/cli#4828`).
- **Changes Made:**
  - Switched both `Dockerfile` stages from `node:22-alpine` to `node:22-bookworm-slim` (glibc) so `linux-x64-gnu` native bindings work cleanly.
  - Updated fallback install to `rm -f package-lock.json && npm install ...` so `npm/cli#4828` cannot drop optional native bindings when resolving from a stale lockfile.
  - Switched `HEALTHCHECK` from `wget` to built-in Node 22 `fetch`.
  - Synced `src/data/releaseNotes.ts` to `2.7.6`.
- **Manual Follow-Ups Required:**
  - Push updated `Dockerfile` to GitHub `main` and re-run **Deploy Heimdal Backend (AWS eu-north-1)**.
- **Verification:** `compile_applet` and `lint_applet` run post-edit.

---

### v2.7.5 — 2026-12-27 — Fix Dockerfile `npm ci` Failure on Stale `package-lock.json`
- **Author:** AI Coding Agent
- **User Request:** AWS initial CloudFormation stack (`heimdal-backend`: ECR + VPC + Secret + ALB + ECS cluster) succeeded in `3m 45s`, but **Build & push image to ECR** failed in `Dockerfile` because `npm ci` reported missing `@babel/*` / `@rollup/*` transitive dependencies in the GitHub repo's `package-lock.json`.
- **Changes Made:**
  - Updated `Dockerfile` builder and runner stages to run `npm ci --no-audit --no-fund || npm install --no-audit --no-fund` (with `--omit=dev` in runner) when `package-lock.json` exists.
  - Synced `src/data/releaseNotes.ts` to `2.7.5`.
- **Manual Follow-Ups Required:**
  - Commit/push the updated `Dockerfile` to GitHub (and optionally regenerate `package-lock.json` with `npm install --package-lock-only`), then re-run **Deploy Heimdal Backend (AWS eu-north-1)**.
- **Verification:** `npm run build:server`, `compile_applet`, and `lint_applet` run post-edit.

---

### v2.7.4 — 2026-12-27 — Add Scoped ELB & ECS `iam:CreateServiceLinkedRole` Permission
- **Author:** AI Coding Agent
- **User Request:** `heimdal-backend` stack creation failed on `LoadBalancer` with `AccessDenied` for `iam:CreateServiceLinkedRole` on `AWSServiceRoleForElasticLoadBalancing`.
- **Changes Made:**
  - Added `Sid: ServiceLinkedRoles` to `HeimdalDeployEuNorth1` in `infra/aws/github-oidc-role.yaml` granting `iam:CreateServiceLinkedRole` strictly for `elasticloadbalancing.amazonaws.com` and `ecs.amazonaws.com` (conditioned on `iam:AWSServiceName`).
  - Synced `src/data/releaseNotes.ts` to `2.7.4`.
- **Manual Follow-Ups Required:**
  - Apply the inline policy update to `heimdal-github-deploy-role` in AWS CloudShell, delete the rolled-back `heimdal-backend` stack (`aws cloudformation delete-stack`), and re-run **Deploy Heimdal Backend (AWS eu-north-1)**.
- **Verification:** `compile_applet` and `lint_applet` run post-edit.

---

### v2.7.3 — 2026-12-27 — Fix AWS GitHub OIDC Trust Policy for Immutable `@id` `sub` Claim
- **Author:** AI Coding Agent
- **User Request:** CloudTrail `AssumeRoleWithWebIdentity` event revealed the exact root cause of the `AccessDenied` failure.
- **Confirmed Root Cause (via CloudTrail `f380adbf-04ad-4dac-86f0-a191effac13f`):**
  - GitHub emitted the **immutable-ID OIDC `sub` claim**:
    `repo:TRIPPLEAISYSYTEMS@247014485/HEIMDAL@1481870245:ref:refs/heads/main`
  - `infra/aws/github-oidc-role.yaml` previously only allowed `repo:TRIPPLEAISYSYTEMS/HEIMDAL:ref:refs/heads/main` (without `@247014485` / `@1481870245`).
  - Note: CloudFormation's managed RCP was NOT blocking it — the trust policy reached STS cleanly and simply rejected the non-matching `sub`.
- **Changes Made:**
  - Added `GitHubOrgId` (`247014485`) and `GitHubRepoId` (`1481870245`) parameters to `infra/aws/github-oidc-role.yaml` and updated `token.actions.githubusercontent.com:sub` to allow both classic and `@id` exact branch-pinned values (no wildcards).
  - Synced `src/data/releaseNotes.ts` to `2.7.3`.
- **Manual Follow-Ups Required:**
  - Apply the updated trust policy to `heimdal-github-deploy-role` via AWS CloudShell one-liner (or update the `heimdal-github-oidc` CloudFormation stack with the updated `infra/aws/github-oidc-role.yaml`), then re-run **Deploy Heimdal Backend (AWS eu-north-1)**.
- **Verification:** `compile_applet` and `lint_applet` run post-edit.

---

### v2.7.2 — 2026-12-27 — Align Exact `TRIPPLEAISYSYTEMS/HEIMDAL` Casing & Diagnose AWS OIDC Block
- **Author:** AI Coding Agent
- **User Request:** GitHub Actions OIDC deploy still failed with `Not authorized to perform sts:AssumeRoleWithWebIdentity` after updating `GitHubOrg` to lowercase `trippleaisysytems`; screenshot revealed the live GitHub URL is uppercase `https://github.com/TRIPPLEAISYSYTEMS/HEIMDAL/`.
- **Root-Cause Findings:**
  - Verified live GitHub org casing is **`TRIPPLEAISYSYTEMS`** (uppercase), while GitHub Pages DNS origin remains lowercase `https://trippleaisysytems.github.io`.
  - Because **both** uppercase and lowercase `GitHubOrg` failed `sts:AssumeRoleWithWebIdentity`, the likely blocker is either (a) the new AWS experience's managed **Resource Control Policy (`ManagedAccountResourceControlPolicy` / `DenyAnyoneOutsideMyOrgAndAWS`)** denying external `sts:AssumeRoleWithWebIdentity`, (b) a mismatched `AWS_DEPLOY_ROLE_ARN` secret or branch/environment `sub` claim, or (c) OIDC provider audience config.
- **Changes Made:**
  - Reverted/aligned GitHub org casing to **`TRIPPLEAISYSYTEMS/HEIMDAL`** across `infra/aws/github-oidc-role.yaml`, `src/components/SettingsModal.tsx`, `src/views/SettingsView.tsx`, `src/lib/androidBridge.ts` (`HEIMDAL_RELEASES_URL`, `HEIMDAL_ACTIONS_APK_URL`), `android/README.md`, and `docs/security/01-security-rules.md`.
  - Kept `https://trippleaisysytems.github.io` lowercase for DNS/Pages/CORS and `com.trippleaisystems.heimdal` unchanged for Android.
  - Added a non-secret OIDC claim inspection step (`iss`, `aud`, `sub`, `repository`, `ref`) in `.github/workflows/deploy-aws-backend.yml` before `aws-actions/configure-aws-credentials@v4`.
  - Synced `src/data/releaseNotes.ts` to `2.7.2`.
- **Manual Follow-Ups Required:**
  - Check the exact denial message in AWS **CloudShell** (`aws iam get-role` + `aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=AssumeRoleWithWebIdentity`). If `ManagedAccountResourceControlPolicy` (`DenyAnyoneOutsideMyOrgAndAWS`) is blocking external OIDC, use local CLI / CloudShell deploy (`infra/aws/deploy-eu-north-1.sh`) instead.
- **Verification:** `compile_applet` and `lint_applet` run post-edit.

---

### v2.7.1 — 2026-12-27 — Standardize GitHub Org Capitalization (`trippleaisysytems/HEIMDAL`)
- **Author:** AI Coding Agent
- **User Request:** Fix capitalization inconsistencies across GitHub-related files after AWS OIDC deploy failed with `Not authorized to perform sts:AssumeRoleWithWebIdentity`.
- **Changes Made:**
  - Updated `infra/aws/github-oidc-role.yaml` description and `GitHubOrg` default from `TRIPPLEAISYSYTEMS` to `trippleaisysytems`, and added case-sensitivity descriptions for `GitHubOrg`, `GitHubRepo` (`HEIMDAL`), and `GitHubBranch` (`main`).
  - Standardized GitHub repository URLs from `TRIPPLEAISYSYTEMS/HEIMDAL` to `trippleaisysytems/HEIMDAL` in `src/components/SettingsModal.tsx` and `src/views/SettingsView.tsx`.
  - Standardized workspace operator casing to `trippleaisysytems` in `docs/security/01-security-rules.md`.
  - Synced `APP_RELEASE_VERSION` and `RELEASE_NOTES` in `src/data/releaseNotes.ts` to `2.7.1`.
  - Preserved all historical entries (including `v1.0.0` baseline) unchanged and kept Android package ID `com.trippleaisystems.heimdal` untouched.
- **Manual Follow-Ups Required:**
  - Push/commit the updated `infra/aws/github-oidc-role.yaml` to GitHub, then update the `heimdal-github-oidc` CloudFormation stack in `eu-north-1` (setting `GitHubOrg` to `trippleaisysytems`) or update the `heimdal-github-deploy-role` trust policy in IAM, then re-run **Deploy Heimdal Backend (AWS eu-north-1)**.
- **Verification:** `grep` confirmed zero remaining `TRIPPLEAISYSYTEMS` outside historical `AGENT_HANDOFF.md` `v1.0.0`; `compile_applet` and `lint_applet` run post-edit.

---

### v2.7.0 — 2026-12-26 — Bidirectional Remote Desktop Section & AI Agent Handoff Log
- **Author:** AI Coding Agent
- **User Request:** Add a Chrome Remote Desktop–style Remote Desktop section enabling bidirectional screen mirroring + full remote control between the Android APK and Windows PC over Heimdal's authenticated server relay, with trusted paired devices and instant stop; add permanent append-only AI agent handoff log with versioning and full past history.
- **Changes Made:**
  - **Server Relay (`server/pilot/remoteDesktop.ts`, `server/pilot/pilotHub.ts`, `server/pilot/pilotRouter.ts`, `server/pilot/riskEngine.ts`):**
    - Added `remoteScreen` & `remoteControl` capability flags on paired devices.
    - Added strict Zod schemas for `RemoteInputEvent` (`move`, `click`, `dblclick`, `rightclick`, `mousedown`, `mouseup`, `swipe`, `scroll`, `key`, `text`, `nav`), normalized `[0,1]` coordinates, allowlisted shortcuts/Android nav actions, `512 KB` base64 frame cap, `60 events/sec` per-socket input rate limit, and `10 min` idle timeout.
    - Added session lifecycle methods on `PilotHub` (`startRemoteSession`, `updateRemoteSession`, `stopRemoteSession`, `stopRemoteSessionsForDevice`, `stopAllRemoteSessions`) with audit entries and automatic cleanup on `pilot:stop`, device revocation, host disconnect, and `deleteUserData`.
    - Added `remote:session_start`, `remote:session_state`, `remote:session_accept`, `remote:session_stop`, `remote:quality_update`, `remote:mode_update`, `remote:frame` (with `bufferedAmount > 512 KB` drop-stale-frame backpressure), and `remote:input` WebSocket handlers plus `GET /api/pilot/remote/sessions` & `POST /api/pilot/remote/sessions/stop` REST routes.
  - **Web / APK / Desktop UI (`src/views/RemoteDesktopView.tsx`, `src/lib/pilot/remoteDesktopTypes.ts`, `src/context/PilotContext.tsx`, `src/lib/pilot/pilotApiClient.ts`, `src/components/Sidebar.tsx`, `src/components/MobileNavBar.tsx`, `src/App.tsx`, `src/lib/pilot/platformRiskClient.ts`, `src/lib/androidBridge.ts`):**
    - Added standalone **Remote Desktop** route (`remote`) in Desktop Sidebar (`Core`) and Mobile `More` drawer.
    - Built device picker grid, **Share This Device** card (Android native `MediaProjection` or browser `getDisplayMedia` fallback), live HTML `<canvas>` viewer (zero per-frame React re-renders), **Trackpad** cursor mode, double-tap/long-press right-click, tap ripple feedback, `Eco`/`Balanced`/`Sharp` presets, `Control`/`View Only` toggle, fullscreen toggle, inline text sender + PC shortcuts / Android `Back`/`Home`/`Recents` dock, and instant **Stop All / Disconnect** controls.
    - Wired `heimdal://remote`, `heimdal://mirror`, and `heimdal://remote-desktop` deep links.
  - **Android Native (`android/app/src/main/java/com/trippleaisystems/heimdal/ScreenMirrorService.kt`, `HeimdalRemoteAccessibilityService.kt`, `HeimdalNativeBridge.kt`, `MainActivity.kt`, `AndroidManifest.xml`, `res/xml/heimdal_accessibility_config.xml`, `res/values/strings.xml`, `proguard-rules.pro`):**
    - Implemented foreground `mediaProjection` screen capture service with persistent ongoing notification and instant **Stop** action.
    - Implemented optional user-enabled Accessibility Service supporting remote taps, double taps, long-press, swipes, scrolls, focused-field text input, and global `BACK`/`HOME`/`RECENTS`.
    - Added ProGuard `-keep` rules and `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_MEDIA_PROJECTION` manifest permissions.
  - **Windows Companion (`heimdal-pilot/heimdal_pilot/remote_host.py`, `daemon.py`, `pyproject.toml`):**
    - Added `mss` + `pillow` scaled JPEG capture loop and allowlisted `pyautogui` input executor (`FAILSAFE = True`).
    - Added `mss>=9.0.1` to `heimdal-desktop` optional extras.
  - **Release Notes & Agent Continuity:**
    - Bumped `src/data/releaseNotes.ts` to `2.7.0`.
    - Created `AGENT_HANDOFF.md` and `AGENTS.md` with full reconstructed project history and standing instructions.
- **Manual Follow-Ups Required:**
  - Rebuild and install the **Android APK** via `.github/workflows/build-android-apk.yml` (enables `ScreenMirrorService` & optional `HeimdalRemoteAccessibilityService`).
  - Install updated Windows extras (`pip install 'heimdal-pilot[heimdal-desktop]'`) or rebuild via `.github/workflows/build-windows-app.yml`.
- **Verification:** See final turn verification (`remoteDesktop.test.ts`, `androidBridge.test.ts`, `pilotBridge.test.ts`, `tsc --noEmit`, `npm run build`, `py_compile`, live HTTP `200` checks).

---

### v2.6.4 — 2026-12-26 — Clean Mobile/APK Header & Heimdal AI Android Widget
- **Summary:** Hidden the top search bar inside the Android APK (`!isHeimdalAndroidApp()`) and removed the mobile phone search icon button in `src/components/TopBar.tsx` while preserving desktop `Ctrl+K` quick search.
- **Android Additions:** Created 4×2 home-screen widget `HeimdalAiWidgetProvider.kt` (`widget_heimdal_ai.xml`, `heimdal_ai_widget_info.xml`) with one-tap **Voice** (`heimdal://orb-listen`), **Instruct PC** (`heimdal://pc-command`), **Quick Log** (`heimdal://capture`), and **Orb Mode** (`heimdal://orb`), registered in `AndroidManifest.xml`, synced in `WidgetDataStore.kt`, and kept in `proguard-rules.pro`.
- **Deep Links:** Added `'orb'` and `'orb-listen'` across `MainActivity.kt`, `src/lib/androidBridge.ts`, and `src/App.tsx`.
- **Verification:** `14/14` Vitest tests (`androidBridge`, `pilotBridge`), `tsc --noEmit` 0 errors, `compile_applet` succeeded, `/` & `/api/health` returned `200`.
- **Manual Follow-Up:** Rebuild Android APK via `build-android-apk.yml` to install the new widget.

---

### v2.6.3 — 2026-12-26 — Fuller Multi-Spectral Particle Orb & Subtle Background Blur
- **Summary:** Upgraded `src/components/pilot/HeimdalParticleOrb.tsx` to 580 layered stage particles (shell, inner core, outer corona, equatorial ribbon) and 96 button particles using 5-color multi-spectral palettes, brighter halos, nebula blooms, and orbiting ring beads.
- **Orb Stage:** Scaled `src/components/pilot/PilotOrbHud.tsx` up to `260–600px` with `backdrop-blur-[6px] bg-[#030716]/25`.
- **Verification:** `compile_applet` & `lint_applet` passed (0 errors).

---

### v2.6.2 — 2026-12-26 — Native Windows Desktop App, Unified Workspace/PC & Full-Screen Orb Mode
- **Summary:** Removed the split `Platform | Windows PC` toggle and introduced `inferCommandDomain` / `parseUnifiedCommand` in `src/lib/pilot/commandDispatch.ts`.
- **Native Windows App:** Added `src/lib/desktopBridge.ts`, `heimdal-pilot/heimdal_pilot/desktop_app.py` (WebView2), `Start Heimdal Desktop.cmd`, `HeimdalDesktop.spec`, and `.github/workflows/build-windows-app.yml`.
- **Orb Mode UX:** Replaced the bottom `Heimdal Voice` pill with a circular Particle Orb trigger button; entering Orb Mode smoothly hides workspace chrome leaving only `ConstellationBackground` and the neural Orb stage.
- **Verification:** `py_compile`, `27/27` Vitest, `compile_applet`, `lint_applet`, `NO_ULTRON_FOUND`, HTTP `200`.

---

### v2.6.1 — 2026-12-26 — Android Phone APK → Windows PC Remote Command Pipeline
- **Summary:** Enabled sending PC commands directly from the Android APK (`source: 'android'`, `heimdal://pc-command`), propagated `resultMessage` replies back to Android native notifications, expanded safe Python daemon executors (`open_app`, `open_url_safe`, `get_system_info`, `get_battery_status`), and added Android `PC Remote` app shortcut.
- **Verification:** `py_compile`, `26/26` Vitest, `compile_applet`, `lint_applet`, HTTP `200`.

---

### v2.6.0 — 2026-12-26 — Unified Heimdal AI Workspace, Release Notes & Five Security Documents
- **Summary:** Redesigned `IntelligenceView.tsx` into the unified **Heimdal AI Workspace** (`HeimdalWorkspaceBar.tsx`, 8 single-line tabs). Added in-app release notes banner/modal (`src/data/releaseNotes.ts`, `GET /api/releases`). Implemented **Five Documents Before You Vibe Code** (`docs/security/01-security-rules.md`..`05-launch-checklist.md`) plus server hardening (progressive login lockout, immediate token revocation on logout, complete `DELETE /api/account` clearing Pilot devices/approvals/audits, `timingSafeEqual` webhook secret verification).

---

### v2.5.0 — 2026-12-26 — Heimdal Pilot Integration & Full Rebrand
- **Summary:** Merged OpenUltron PC Pilot capabilities into HEIMDAL and rebranded all user-facing and source references to **Heimdal** (`heimdal-pilot/`, `/api/pilot/*`, `/api/pilot/ws`, QR pairing with 5m codes, SHA-256 hashed `hdp_` device tokens, risk classifier `safe`/`confirm`/`blocked` with 60s auto-deny, Undo stack for reversible platform actions, `"Hey Heimdal"` wake word & local Voice ID).

---

### v2.4.0 — 2026-12-20 — Multi-Model AI Hub, M-Pesa Billing & Privacy Controls
- **Summary:** Multi-provider AI routing with isolated BYOK key testing, local Ollama fallback support, agent memory vault, M-Pesa payment billing, opt-in communication preferences, public unsubscribe route, cookie consent banner, and self-service data deletion.

---

### v1.0.0 — Migration Baseline — GitHub Import of `TRIPPLEAISYSYTEMS/HEIMDAL`
- **Summary:** Migrated core HEIMDAL Personal Intelligence OS (Command Center, Productivity, Ventures, Clients/CRM, Finance KES, Study Hub, Wellness, Knowledge & Capture, Automations, Analytics & Vault, Settings, Supabase Auth + local fallback, PWA, Android WebView APK shell with 3 home-screen widgets and deep links) onto port `3000` (`0.0.0.0`).
