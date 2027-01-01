export type ReleaseHighlightCategory = 'feature' | 'security' | 'improvement';

export interface ReleaseNoteEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  noticeBanner: string;
  highlights: {
    category: ReleaseHighlightCategory;
    title: string;
    detail: string;
  }[];
}

export const RELEASE_NOTES_STORAGE_KEY = 'heimdal_last_seen_release_v1';

/**
 * Update APP_RELEASE_VERSION and prepend a new entry to RELEASE_NOTES
 * whenever shipping changes so users automatically see a What's New notice.
 */
export const APP_RELEASE_VERSION = '2.10.3';

export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '2.10.3',
    date: '2027-01-01',
    title: 'Security: Supabase Key-Role Swap Safeguards',
    summary:
      'Added automatic checks on both the server and browser to detect if Supabase anon/publishable keys and service_role/secret keys are accidentally swapped during AWS or frontend setup.',
    noticeBanner:
      'Update v2.10.3: Added Supabase anon vs service_role key swap detection and fail-safe guards.',
    highlights: [
      {
        category: 'security',
        title: 'Server Admin Client Guard',
        detail:
          'Refuses to initialize the server admin client if SUPABASE_SERVICE_ROLE_KEY holds an anon/publishable key and logs a clear startup warning without printing secret values.',
      },
      {
        category: 'security',
        title: 'Browser Secret Key Protection',
        detail:
          'Prevents the browser app from initializing Supabase if a service_role/secret key is mistakenly placed in VITE_SUPABASE_ANON_KEY.',
      },
    ],
  },
  {
    version: '2.10.2',
    date: '2027-01-01',
    title: 'Fix: Windows Desktop App Launch Crash',
    summary:
      'Fixed the Windows Heimdal.exe startup crash caused by relative package imports when launched as a bundled desktop script, hardened flat-layout package installation, and added automated launch checks before Windows builds.',
    noticeBanner:
      'Update v2.10.2: Fixed the Windows Heimdal Desktop startup crash and added pre-build install/launch tests.',
    highlights: [
      {
        category: 'improvement',
        title: 'Clean Windows EXE & Script Startup',
        detail:
          'Switched PyInstaller to a dedicated launcher wrapper, replaced relative imports with absolute heimdal_pilot package imports, and included all PC executor modules inside Heimdal.exe.',
      },
      {
        category: 'improvement',
        title: 'Reliable Install & CI Verification',
        detail:
          'Configured explicit package discovery in pyproject.toml for pip/uv editable installs and added automated import, safety, and entrypoint tests to the Windows build workflow.',
      },
    ],
  },
  {
    version: '2.10.1',
    date: '2027-01-01',
    title: 'Fix: Live Dashboard Task Logging & PC Tool Execution in Chat',
    summary:
      'Reconnected Heimdal AI chat turns to live workspace and PC tool execution so tasks, projects, finance entries, notes, and PC actions actually run on your dashboard with confirmation receipts.',
    noticeBanner:
      'Update v2.10.1: Heimdal AI now executes workspace edits and PC commands live in chat with ✓/⏳ action receipts.',
    highlights: [
      {
        category: 'improvement',
        title: 'Real Workspace Edits From AI Chat',
        detail:
          'Enabled tool calling across NVIDIA NIM and OmniRoute chat turns for actionable requests, wired execution directly into your Dashboard state, and kept simple greetings fast.',
      },
      {
        category: 'improvement',
        title: 'Clear Action Receipts',
        detail:
          'Replies now show exactly which tasks, records, or PC commands actually ran (✓), paused for approval (⏳), or failed (⚠), eliminating phantom claims.',
      },
    ],
  },
  {
    version: '2.10.0',
    date: '2027-01-01',
    title: 'PC Task Runner, Upgraded Windows Pilot Executor & Voice Presets',
    summary:
      'Wired OpenUltron-style Windows PC task execution into Heimdal AI, voice commands, and a new PC Tasks tab — covering apps/windows/media/clipboard, screenshot vision and GUI control, confined file operations, approval-gated PowerShell/shell, and browser automation — plus unified Heimdal Voice Presets synced across web and PC.',
    noticeBanner:
      'Update v2.10.0: Full PC task execution wired into Heimdal Pilot plus one-click Heimdal Voice Presets with live audio preview.',
    highlights: [
      {
        category: 'feature',
        title: 'PC Task Runner & Modular Windows Daemon',
        detail:
          'New PC Tasks tab in Heimdal Pilot with capability badges, quick-action forms, live output feed, and screenshot preview modal backed by modular Python executors on Windows.',
      },
      {
        category: 'security',
        title: 'Dual Risk Gate, Folder Confinement & Emergency Stop',
        detail:
          'Safe tasks auto-run; PowerShell/shell, file moves/deletes/organizing, form submission, and power actions pause for human approval on both the hub and local PC daemon. File access is confined to standard user folders and destructive disk/security commands are blocked.',
      },
      {
        category: 'feature',
        title: 'Unified Heimdal Voice Presets',
        detail:
          'Choose between Tactical Brief, Calm Assistant, Deep Analyst, Energetic Direct, or Silent Text-Only presets, adjust voice timbre and speaking speed, audition via Preview Voice, and sync automatically to your paired PC.',
      },
    ],
  },
  {
    version: '2.9.0',
    date: '2027-01-01',
    title: 'Fast Combo Router (OpenUltron-Style Rebuild) & OmniRoute Support',
    summary:
      'Stripped out Heimdal’s slow scoring and nested-retry routing pipeline and rebuilt it around a single-pass OpenUltron-style combo router (heimdal-free) with isolated 12s first-token failover, parallel NVIDIA key probing, optional OmniRoute gateway routing, and PC-to-phone routing key sync.',
    noticeBanner:
      'Update v2.9.0: API key routing rebuilt around a fast single-pass combo router with OmniRoute support and paired-device key sync.',
    highlights: [
      {
        category: 'improvement',
        title: 'Single-Pass Fast Failover & Isolated Timers',
        detail:
          'Removed weighted route scoring, quota header parsing, and nested retries. Every NVIDIA key and fast fallback model hop now runs with its own fresh first-token timer so a stalled key fails over instantly instead of hanging.',
      },
      {
        category: 'feature',
        title: 'Optional OmniRoute Gateway & Parallel Key Probes',
        detail:
          'Configure an optional OmniRoute gateway URL (default combo heimdal-free) right inside Models & Keys, and probe all backup NVIDIA keys concurrently in one fast round-trip.',
      },
      {
        category: 'security',
        title: 'Paired PC-to-Phone Routing Key Sync',
        detail:
          'Sync only NVIDIA NIM and OmniRoute routing credentials between your authenticated paired devices over the Pilot relay while keeping personal integration secrets locked to their host.',
      },
    ],
  },
  {
    version: '2.8.1',
    date: '2026-12-29',
    title: 'iOS 18 Frosted Glassmorphism for Light Mode',
    summary:
      'Upgraded Light Mode panels, header/sidebar chrome, tinted cards, inputs, modals, and buttons to luminous iOS 18 style frosted glass with deeper optical blur, white specular rim highlights, subtle hairline framing, and tactile press feedback.',
    noticeBanner:
      'Update v2.8.1: iOS 18 style frosted glassmorphism applied to Light Mode panels and buttons.',
    highlights: [
      {
        category: 'improvement',
        title: 'Translucent iOS 18 Frosted Glass Panels',
        detail:
          'Light Mode cards, sticky chrome, modals, and tinted containers now blend translucent milky sheen with stronger backdrop blur and saturation, white specular inner edges, and softer layered shadows while letting the sunrise mountain backdrop glow through.',
      },
      {
        category: 'improvement',
        title: 'Tactile Glass Buttons & Inputs',
        detail:
          'Primary, neutral, and tinted Light Mode buttons now feature glossy iOS 18 specular bevels, gentle depth shadows, and responsive scale press feedback alongside recessed frosted inputs.',
      },
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-29',
    title: 'Horizon Light Theme, Constant Header Bar & Contextual Subsection Sidebar',
    summary:
      'Redesigned all themes using your sunrise mountain photograph and color tone for Light Mode, moved primary navigation into a constant sticky header bar across every screen, and repurposed the left sidebar to show live subsections and quick tweaks for the active section.',
    noticeBanner:
      'Update v2.8.0: New Horizon Light theme, constant top navigation bar, and contextual subsection/tweaks sidebar.',
    highlights: [
      {
        category: 'feature',
        title: 'Horizon Light Theme & Harmonized Dark/God Modes',
        detail:
          'Light Mode now features the cropped sunrise red-rock mountain backdrop beneath airy frosted glass with cerulean sky blue primary tones, warm copper-amber highlights, and crisp indigo-slate ink. Dark Mode (Alpine Night) and God Mode were refined to share the same cohesive contrast and surface language.',
      },
      {
        category: 'feature',
        title: 'Constant Header Navigation Across All Screens',
        detail:
          'Primary section links now live in a constant sticky two-row desktop header bar with brand lockup, global search/capture, theme switcher, alerts, and clean underline active states.',
      },
      {
        category: 'feature',
        title: 'Contextual Sidebar for Subsections & Tweaks',
        detail:
          'The collapsible desktop sidebar now adapts to whichever section you open—displaying live subsections plus context-specific quick tweaks such as Focus Lock, Briefing Period, Context Drawer toggle, AI Permission Level, Timezone, Currency, and quick actions.',
      },
    ],
  },
  {
    version: '2.7.14',
    date: '2026-12-29',
    title: 'NVIDIA Streaming Timeout Fix & Faster Latency-Aware Routing',
    summary:
      'Fixed NVIDIA NIM timeouts caused by oversized prompts, streaming header/parameter quirks, and rigid 45s cutoffs. Routing now avoids slow/timed-out models and offers instant one-click fallback to fast models.',
    noticeBanner:
      'Update v2.7.14: Fixed NVIDIA streaming timeouts, trimmed prompts for faster replies, and added latency-aware routing.',
    highlights: [
      {
        category: 'improvement',
        title: 'Root-Cause NVIDIA Streaming Fixes',
        detail:
          'Removed problematic stream_options on NVIDIA NIM, added proper Accept headers, scaled max tokens by reasoning depth, handled non-SSE JSON replies, and replaced the rigid 45s cutoff with a two-stage first-token + sliding idle timeout.',
      },
      {
        category: 'improvement',
        title: 'Leaner Prompts for Instant Replies',
        detail:
          'Short conversational messages like "HI" no longer carry a 32KB workspace dump or unused tool instructions, drastically cutting wait time to the first token.',
      },
      {
        category: 'improvement',
        title: 'Faster Routing & Live Thinking Status',
        detail:
          'Routing now tracks per-model speed and recent timeouts, stops retrying stalled models, ranks faster native NVIDIA models first, shows live status with elapsed seconds while waiting, and offers a one-click fast-model switch on timeout.',
      },
    ],
  },
  {
    version: '2.7.13',
    date: '2026-12-28',
    title: 'Root-Cause Connectivity Fix & Automatic Per-Key Model Detection',
    summary:
      'Fixed cross-origin error handling and retired NVIDIA models behind failed chat/sync requests, and added automatic model detection so Heimdal lists every available model for your plugged-in API key.',
    noticeBanner:
      'Update v2.7.13: Fixed connectivity/model errors and added automatic model detection for your API key.',
    highlights: [
      {
        category: 'improvement',
        title: 'Automatic Model Detection per API Key',
        detail:
          'When you save or load an API key, Heimdal now queries the provider directly, saves the detected models on your device, displays a selectable list right inside the key card, and automatically switches off any retired model.',
      },
      {
        category: 'improvement',
        title: 'Replaced Retired NVIDIA NIM Default Models',
        detail:
          'Replaced end-of-life NVIDIA defaults (Llama 3.3 70B Instruct and DeepSeek R1) with current live NVIDIA NIM models including Nemotron 3 Ultra 550B, Nemotron 3.5 Lightning, Qwen 4, Kimi K3.1 Pro, and Gemma 3 12B.',
      },
      {
        category: 'security',
        title: 'Root-Cause CORS, Origin & Error-Handling Fixes',
        detail:
          'Applied CORS headers and no-store caching before body parsing, ensured API errors always return structured JSON with CORS headers, normalized configured origins safely, allowed Android WebView origin by default, and added clear offline/connection messages.',
      },
    ],
  },
  {
    version: '2.7.12',
    date: '2026-12-27',
    title: 'AI Streaming Fix, Clear Key Sync Status & Luminous Aurora Themes',
    summary:
      'Fixed the "Stream ended without a final response" bug on AI chat streams, improved reasoning-model handling and API key persistence/feedback, and infused both Dark and Light themes with richer color and drifting aurora aura.',
    noticeBanner:
      'Update v2.7.12: Fixed AI chat streaming and refreshed Dark & Light themes with vivid aurora aura.',
    highlights: [
      {
        category: 'improvement',
        title: 'Fixed AI Chat Streaming & DeepSeek R1 Handling',
        detail:
          'Resolved premature server stream disconnects that ended chat turns empty, added keepalive pings for long reasoning turns, forwarded your configured backend URL, and added safe reasoning-content fallback.',
      },
      {
        category: 'improvement',
        title: 'Clearer Local vs. Cloud API Key Feedback',
        detail:
          'Key removals and connection-test results now persist cleanly on-device, and expired-session cloud sync warnings appear separately in amber from the green local-save confirmation.',
      },
      {
        category: 'feature',
        title: 'Richer Color & Aura in Dark and Light Themes',
        detail:
          'Added soft drifting multi-hue aurora glows, translucent frosted glass cards, hue-matched rim highlights, and subtle glowing primary buttons across both Light and Dark themes while keeping text sharp and accessible.',
      },
    ],
  },
  {
    version: '2.7.11',
    date: '2026-12-27',
    title: 'Reliable Pilot Sync & WebSocket Reconnect Fix',
    summary:
      'Stopped the repeating Reconnecting loop in Heimdal AI, routed Pilot WebSockets through your configured backend URL, separated WebSocket ticket rate limits from API key tests, and surfaced clear sync error messages.',
    noticeBanner:
      'Update v2.7.11: Fixed the Pilot sync error and repeating Reconnecting loop.',
    highlights: [
      {
        category: 'improvement',
        title: 'No More Repeating Reconnect Loops',
        detail:
          'Routine workspace updates and toasts no longer tear down and restart the live Pilot connection, and concurrent sync requests are deduplicated with smart backoff.',
      },
      {
        category: 'improvement',
        title: 'Correct Cross-Origin WebSocket Routing',
        detail:
          'Live Pilot connections now follow your configured backend API base URL instead of assuming the page host, fixing sync failures on hosted web builds.',
      },
      {
        category: 'security',
        title: 'Clear Sync Diagnostics & Dedicated Ticket Limit',
        detail:
          'WebSocket tickets now use their own rate limit separate from provider key tests, and sync banners now explain the exact reason when authentication, limits, or backend availability block syncing.',
      },
    ],
  },
  {
    version: '2.7.10',
    date: '2026-12-27',
    title: 'Focus Mode Auto-Clear, Persistent API Keys & NVIDIA NIM Focus',
    summary:
      'Completed tasks now disappear immediately from Focus Mode, plugged-in API keys stay saved across restarts with automatic session refresh, and NVIDIA NIM is now the sole active AI provider while other models sit under Coming Soon in Settings.',
    noticeBanner:
      'Update v2.7.10: Tasks clear immediately from Focus Mode, API keys stay saved, and non-NVIDIA models moved to Coming Soon.',
    highlights: [
      {
        category: 'improvement',
        title: 'Ticked Tasks Clear From Focus Mode',
        detail:
          'Venture tasks, course assignments, deliverables, client items, subtasks, and priority tasks now disappear immediately from Focus Mode when ticked off while keeping progress bars accurate.',
      },
      {
        category: 'security',
        title: 'Persistent API Keys & Auto Token Refresh',
        detail:
          'Plugged-in API keys now persist across reloads and APK restarts instead of resetting to No Key, with automatic session-token refresh and clear feedback when cloud sync is unavailable.',
      },
      {
        category: 'feature',
        title: 'NVIDIA NIM Active · Others in Coming Soon',
        detail:
          'Heimdal now surfaces NVIDIA NIM exclusively in active chat and model pickers. All other AI providers are neatly listed in a Coming Soon section under Settings → AI & Providers.',
      },
    ],
  },
  {
    version: '2.7.9',
    date: '2026-12-27',
    title: 'Android APK Persistent Sign-In & Keystore Auth Vault',
    summary:
      'Fixed unexpected sign-outs in the Android APK by adding a hardware-encrypted native Auth Vault, preventing mid-session service worker reloads during token refresh, removing duplicate resume refresh bursts, and eliminating OAuth cold-start double loads.',
    noticeBanner:
      'Update v2.7.9: Fixed unexpected Android APK logouts with encrypted native session backup.',
    highlights: [
      {
        category: 'security',
        title: 'Encrypted Native Auth Vault',
        detail:
          'Supabase sessions are now mirrored synchronously into an Android Keystore AES-256-GCM encrypted vault so WebView eviction or background kills no longer sign you out. Explicit sign-out clears all storage layers.',
      },
      {
        category: 'improvement',
        title: 'Stable Background Resume & Updates',
        detail:
          'Skipped forced mid-session reloads inside the APK WebView so background app updates never interrupt an active token refresh, and eliminated duplicate OAuth cold-start loads.',
      },
    ],
  },
  {
    version: '2.7.8',
    date: '2026-12-27',
    title: 'Multi-Key NVIDIA NIM Backup Pool & Rate-Limit Failover',
    summary:
      'Added automatic round-robin rotation and per-key cooldown failover across NVIDIA_API_KEY, NVIDIA_API_KEY_2, NVIDIA_API_KEY_3 (and comma-separated key lists) so rate limits seamlessly roll over to backup keys.',
    noticeBanner:
      'Update v2.7.8: Added 3-key NVIDIA NIM backup pool with automatic 429/quota failover.',
    highlights: [
      {
        category: 'feature',
        title: 'Automatic Backup Key Failover',
        detail:
          'When one NVIDIA key returns HTTP 429, 402, or 401/403, Heimdal places only that key on cooldown (hashed via SHA-256 in memory) and immediately retries with the next healthy backup key.',
      },
      {
        category: 'improvement',
        title: 'Multi-Key Health Check Reporting',
        detail:
          'Testing NVIDIA NIM now checks every configured key and reports how many backup keys are healthy without exposing any key values.',
      },
    ],
  },
  {
    version: '2.7.7',
    date: '2026-12-27',
    title: 'NVIDIA NIM Live Model Discovery & Compatibility Fixes',
    summary:
      'Added live NVIDIA NIM model discovery (/v1/models), 422 fallback handling for stream_options/tools, 30s health-check timeout for cold starts, reasoning-safe test limits, and clearer 404/410 endpoint guidance.',
    noticeBanner:
      'Update v2.7.7: Added live NVIDIA NIM model discovery and fixed NIM test/streaming compatibility.',
    highlights: [
      {
        category: 'feature',
        title: 'Live NVIDIA NIM Model Discovery',
        detail:
          'Added refreshNvidiaCatalog using https://integrate.api.nvidia.com/v1/models so active models for your NVIDIA_API_KEY load automatically.',
      },
      {
        category: 'improvement',
        title: 'NVIDIA Streaming & Key-Test Hardening',
        detail:
          'Handles HTTP 422 parameter fallbacks, extends health-check timeout to 30s for NIM cold starts, raises test max_tokens for reasoning models, and explains 404/410 Public API Endpoint gating.',
      },
    ],
  },
  {
    version: '2.7.6',
    date: '2026-12-27',
    title: 'Fix Vite 8 / Rolldown Native Binding in Docker Build',
    summary:
      'Switched Dockerfile from node:22-alpine (musl) to node:22-bookworm-slim (glibc), removed stale package-lock.json before npm install fallback to bypass npm/cli#4828, and switched HEALTHCHECK to built-in Node fetch.',
    noticeBanner:
      'Update v2.7.6: Switched Docker image to node:22-bookworm-slim to resolve Rolldown native binding failure.',
    highlights: [
      {
        category: 'improvement',
        title: 'Reliable Vite 8 / Rolldown Container Builds',
        detail:
          'Using Debian glibc (node:22-bookworm-slim) and clearing stale package-lock.json before fallback install ensures optional native bindings install cleanly for AWS ECR builds.',
      },
    ],
  },
  {
    version: '2.7.5',
    date: '2026-12-27',
    title: 'Fix Docker Build When package-lock.json Is Out of Sync',
    summary:
      'Updated Dockerfile builder and runner stages to automatically fall back to npm install if npm ci fails due to a stale package-lock.json, unblocking the AWS ECR image push and ECS Fargate deploy.',
    noticeBanner:
      'Update v2.7.5: Fixed Dockerfile npm ci fallback so AWS ECR Docker builds succeed even with a stale lockfile.',
    highlights: [
      {
        category: 'improvement',
        title: 'Resilient Docker Dependency Install',
        detail:
          'Both Dockerfile stages now prefer fast deterministic npm ci and automatically fall back to npm install --no-audit --no-fund if package-lock.json is missing transitive packages.',
      },
    ],
  },
  {
    version: '2.7.4',
    date: '2026-12-27',
    title: 'Allow ELB & ECS Service-Linked Roles in AWS Deploy Role',
    summary:
      'Added scoped iam:CreateServiceLinkedRole permissions for elasticloadbalancing.amazonaws.com and ecs.amazonaws.com in infra/aws/github-oidc-role.yaml so first-time ALB and ECS Fargate deployments succeed in eu-north-1.',
    noticeBanner:
      'Update v2.7.4: Added scoped ELB/ECS service-linked role permission to AWS GitHub deploy role.',
    highlights: [
      {
        category: 'improvement',
        title: 'First-Time ALB & ECS Deploy Unblocked',
        detail:
          'Added least-privilege iam:CreateServiceLinkedRole conditioned on iam:AWSServiceName for elasticloadbalancing.amazonaws.com and ecs.amazonaws.com.',
      },
    ],
  },
  {
    version: '2.7.3',
    date: '2026-12-27',
    title: 'Fix AWS GitHub OIDC Trust for Immutable Repo ID Subject Claim',
    summary:
      'Updated infra/aws/github-oidc-role.yaml to match GitHub’s immutable-ID OIDC subject format (repo:TRIPPLEAISYSYTEMS@247014485/HEIMDAL@1481870245:ref:refs/heads/main) alongside the classic format.',
    noticeBanner:
      'Update v2.7.3: Fixed AWS GitHub OIDC trust policy to match GitHub’s repo@ID subject claim.',
    highlights: [
      {
        category: 'security',
        title: 'Pinned Immutable GitHub Owner & Repo IDs',
        detail:
          'CloudTrail confirmed GitHub emits repo:TRIPPLEAISYSYTEMS@247014485/HEIMDAL@1481870245:ref:refs/heads/main; github-oidc-role.yaml now pins GitHubOrgId (247014485) and GitHubRepoId (1481870245) with zero wildcard org/repo matching.',
      },
    ],
  },
  {
    version: '2.7.2',
    date: '2026-12-27',
    title: 'Align Exact GitHub Org Casing & Add OIDC Claim Diagnostics',
    summary:
      'Aligned all GitHub repository URLs and AWS OIDC trust defaults to TRIPPLEAISYSYTEMS/HEIMDAL (verified directly from the live GitHub URL) while keeping the lowercase GitHub Pages hostname, and added non-secret OIDC claim logging to deploy-aws-backend.yml.',
    noticeBanner:
      'Update v2.7.2: Aligned GitHub org URLs/OIDC default to TRIPPLEAISYSYTEMS/HEIMDAL and added OIDC claim diagnostics.',
    highlights: [
      {
        category: 'improvement',
        title: 'Exact GitHub Repo Casing Aligned',
        detail:
          'Updated infra/aws/github-oidc-role.yaml, androidBridge.ts, android/README.md, SettingsModal, SettingsView, and docs/security/01-security-rules.md to TRIPPLEAISYSYTEMS/HEIMDAL.',
      },
      {
        category: 'improvement',
        title: 'Non-Secret OIDC Claim Diagnostics',
        detail:
          'deploy-aws-backend.yml now prints iss, aud, sub, repository, and ref before STS AssumeRoleWithWebIdentity so trust-policy vs. managed RCP blocks are immediately visible.',
      },
    ],
  },
  {
    version: '2.7.1',
    date: '2026-12-27',
    title: 'Uniform GitHub Org Casing for AWS OIDC Deploys',
    summary:
      'Standardized GitHub organization capitalization to trippleaisysytems/HEIMDAL across AWS CloudFormation OIDC defaults, repository links, and security docs to prevent case-sensitive STS AssumeRoleWithWebIdentity failures.',
    noticeBanner:
      'Update v2.7.1: Standardized GitHub org casing (trippleaisysytems/HEIMDAL) across AWS OIDC and repo links.',
    highlights: [
      {
        category: 'improvement',
        title: 'AWS GitHub OIDC Trust Default Fixed',
        detail:
          'Updated infra/aws/github-oidc-role.yaml to default GitHubOrg to lowercase trippleaisysytems and documented case-sensitivity for GitHubOrg, GitHubRepo, and GitHubBranch.',
      },
      {
        category: 'improvement',
        title: 'Uniform Repository Links & Docs',
        detail:
          'Updated SettingsModal, SettingsView, and docs/security/01-security-rules.md to consistently reference trippleaisysytems/HEIMDAL.',
      },
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-26',
    title: 'Bidirectional Remote Desktop & Versioned Agent Handoff Log',
    summary:
      'Added a dedicated Remote Desktop section to mirror and control your Windows PC from your Android phone or your phone from your PC over Heimdal’s authenticated server relay, with instant stop on either screen.',
    noticeBanner:
      'Update v2.7.0 is live: New Remote Desktop section for PC ↔ Phone mirroring & control, plus cleaner mobile/APK header and Heimdal AI widget.',
    highlights: [
      {
        category: 'feature',
        title: 'Remote Desktop (PC ↔ Phone)',
        detail:
          'View and control your Windows PC from your phone APK (with Trackpad mode, shortcuts, and scroll) or share your Android phone screen to your PC with optional Accessibility taps, swipes, and Back/Home/Recents navigation.',
      },
      {
        category: 'security',
        title: 'Trusted Devices & Instant Stop',
        detail:
          'Sessions are strictly scoped to paired devices on your account, validate normalized coordinates and key allowlists, drop stale frames on slow networks, and stop immediately via Disconnect, Stop All, or Android’s ongoing notification.',
      },
      {
        category: 'improvement',
        title: 'Clean APK Header, AI Widget & Agent Handoff Log',
        detail:
          'Hid the top search bar on phone/APK screens, added the 4×2 Heimdal AI Assistant Android widget, and introduced AGENT_HANDOFF.md with full versioned project history for continuity across updates.',
      },
    ],
  },
  {
    version: '2.6.0',
    date: '2026-12-26',
    title: 'Unified Heimdal AI Workspace, Release Notes & Security Controls',
    summary:
      'Combined multi-model AI chat and Heimdal Pilot controls into one workspace, added automatic update notices, and implemented written security, login, data, threat map, and launch checklist safeguards.',
    noticeBanner:
      'Update v2.6.0 is live: Unified Heimdal AI Workspace, stronger sign-in lockout & deletion protections, and Five Security Documents.',
    highlights: [
      {
        category: 'feature',
        title: 'Unified Heimdal AI & Pilot Workspace',
        detail:
          'Chat, models & API keys, memory, usage, paired Windows PC/Android devices, approvals, voice settings, and audit/undo now live together under Heimdal AI.',
      },
      {
        category: 'feature',
        title: 'Live Release Notes & Update Notices',
        detail:
          'Every new release now surfaces a dismissible update note so you always know what changed, with full history available anytime from the top bar or Settings.',
      },
      {
        category: 'security',
        title: 'Login Lockout & Immediate Token Sign-Out',
        detail:
          'Repeated failed sign-in attempts now trigger progressive server-side cooldowns, and signing out revokes active agent session tokens immediately.',
      },
      {
        category: 'security',
        title: 'Complete Deletion & Webhook Verification',
        detail:
          'Account deletion now clears paired Pilot devices, pending approvals, pairing codes, and audit logs in addition to workspace and cloud records. Webhook secrets use constant-time checks.',
      },
      {
        category: 'improvement',
        title: 'Five Pre-Launch Documents Included',
        detail:
          'Written Security Rules, Login Rules, Data Rules, Threat Map, and Launch Checklist are available both in Settings → Privacy, Legal & Data and under docs/security/.',
      },
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-26',
    title: 'Heimdal Pilot Bridge & In-Platform Actions',
    summary:
      'Added hybrid Web, Android, and Windows PC Pilot orchestration with QR pairing, risk-tiered approvals, and reversible platform edits.',
    noticeBanner:
      'Update v2.5.0: Heimdal Pilot QR pairing, human-in-the-loop approvals, and Undo support for platform edits.',
    highlights: [
      {
        category: 'feature',
        title: 'Windows PC Companion & QR Pairing',
        detail:
          'Connect a Windows 10/11 PC using a 5-minute pairing code, SHA-256 hashed device tokens, and instant revocation.',
      },
      {
        category: 'security',
        title: 'Confirm Risky Actions & 60s Auto-Deny',
        detail:
          'Destructive platform edits and risky PC actions pause with Before/After diffs and automatically deny if left unanswered for 60 seconds.',
      },
      {
        category: 'improvement',
        title: 'Direct In-Platform Controls',
        detail:
          'Instruct Heimdal to toggle Focus Lock, switch themes, navigate modules, create tasks, or log KES entries with one-click Undo.',
      },
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-20',
    title: 'Multi-Model AI Hub & Provider Routing',
    summary:
      'Expanded multi-provider AI routing, bring-your-own-key testing, and agent memory vault. (M-Pesa billing was subsequently removed.)',
    noticeBanner:
      'Update v2.4.0: Multi-model AI routing and session BYOK key testing.',
    highlights: [
      {
        category: 'feature',
        title: 'Model Library & Provider Keys',
        detail:
          'Switch seamlessly between supported cloud providers or a local Ollama endpoint, with isolated BYOK testing and usage tracking.',
      },
      {
        category: 'security',
        title: 'Privacy & Account Deletion Controls',
        detail:
          'Added opt-in communication preferences, public unsubscribe route, cookie preference controls, and self-service data deletion.',
      },
    ],
  },
];

export const CURRENT_RELEASE = RELEASE_NOTES[0];

export interface GovernanceDocSummary {
  id: 'security' | 'login' | 'data' | 'threat' | 'launch';
  number: string;
  title: string;
  docPath: string;
  status: 'Implemented' | 'Pre-Launch Gate';
  summary: string;
  checks: { label: string; status: 'Verified' | 'Env-Configured' | 'Pre-Launch Action'; note: string }[];
}

export const FIVE_DOCUMENTS_SUMMARY: GovernanceDocSummary[] = [
  {
    id: 'security',
    number: '01',
    title: 'Security Rules',
    docPath: 'docs/security/01-security-rules.md',
    status: 'Implemented',
    summary: 'Server-side input checks, secrets boundaries, login cooldowns, safe rendering, and security headers.',
    checks: [
      {
        label: 'Server-side validation on API routes',
        status: 'Verified',
        note: 'Zod schemas and strict allowlists validate auth, modules, tools, privacy, webhook IDs, audio MIME types, and provider IDs before processing.',
      },
      {
        label: 'Code/HTML input safety',
        status: 'Verified',
        note: 'React escapes rendered text safely, dynamic URLs validate schemes, and webhook IDs strip unsafe characters.',
      },
      {
        label: 'Passwords & API keys kept out of source code',
        status: 'Verified',
        note: 'Passphrases use scrypt with random salts; API keys and device tokens store SHA-256 hashes only; server secrets live in environment variables.',
      },
      {
        label: 'Failed-login slowdown & lockout',
        status: 'Verified',
        note: 'IP rate limiting plus progressive per-account lockout after 5 wrong attempts (30s up to 15 min) with Retry-After.',
      },
      {
        label: 'Encryption & dependency maintenance',
        status: 'Env-Configured',
        note: 'HSTS enabled in production; TLS terminates at hosting edge. Operator schedules periodic dependency and OS updates.',
      },
    ],
  },
  {
    id: 'login',
    number: '02',
    title: 'Login Rules',
    docPath: 'docs/security/02-login-rules.md',
    status: 'Implemented',
    summary: 'Distinct identities, server-enforced expiry & sign-out revocation, and a least-privilege access table.',
    checks: [
      {
        label: 'Separate sign-in paths per identity',
        status: 'Verified',
        note: 'Human users (Supabase JWT) and paired PCs (hdp_ device token) each authenticate separately.',
      },
      {
        label: 'Server-enforced session expiry & logout',
        status: 'Verified',
        note: 'Supabase session verification, 45s single-use WebSocket tickets, and 5m expiring pairing codes.',
      },
      {
        label: 'Least-privilege role matrix written down',
        status: 'Verified',
        note: 'Guest mode cannot access protected cloud APIs; users and devices only access records scoped to their own owner ID.',
      },
      {
        label: 'Permission change governance',
        status: 'Verified',
        note: 'AI execution tiers (L1-L4) and Pilot safety policies are controlled per owner with confirmation gates on risky actions.',
      },
    ],
  },
  {
    id: 'data',
    number: '03',
    title: 'Data Rules',
    docPath: 'docs/security/03-data-rules.md',
    status: 'Implemented',
    summary: 'Data minimisation, payment provider separation, encryption, verified deletion, and regional privacy laws.',
    checks: [
      {
        label: 'No card numbers stored in database',
        status: 'Verified',
        note: 'Heimdal does not collect or store payment card numbers or billing credentials.',
      },
      {
        label: 'End-to-end deletion workflow',
        status: 'Verified',
        note: 'DELETE /api/account clears workspace modules, tools, A2A tasks, Pilot devices/approvals/audit logs, quota data, and Supabase records/storage when configured.',
      },
      {
        label: 'Jurisdictional compliance mapping',
        status: 'Verified',
        note: 'Covers EU (GDPR), UK (UK GDPR), Brazil (LGPD), Canada (PIPEDA / AB / BC / QC), and Kenya (Data Protection Act, 2019).',
      },
      {
        label: 'Hosting region confirmation',
        status: 'Env-Configured',
        note: 'Production Supabase project region and retention SLA must be confirmed by the operator prior to onboarding external clients.',
      },
    ],
  },
  {
    id: 'threat',
    number: '04',
    title: 'Threat Map',
    docPath: 'docs/security/04-threat-map.md',
    status: 'Pre-Launch Gate',
    summary: 'Entry points ranked by risk across login, forms, uploads, admin/Pilot controls, APIs, and Windows daemon.',
    checks: [
      {
        label: 'Entry points mapped with risk ratings',
        status: 'Verified',
        note: 'Covers login, forms/captures, file/audio uploads, settings/Pilot approval panel, REST/WebSocket APIs, webhooks, and Windows companion.',
      },
      {
        label: 'Pre-launch webhook secret enforcement',
        status: 'Verified',
        note: 'Production rejects n8n webhooks with 503 if N8N_WEBHOOK_SECRET is unset and verifies secrets via timingSafeEqual.',
      },
      {
        label: 'Independent penetration test before clients',
        status: 'Pre-Launch Action',
        note: 'Schedule an authorized external pen test against the deployed staging environment before onboarding external paying clients.',
      },
    ],
  },
  {
    id: 'launch',
    number: '05',
    title: 'Launch Checklist',
    docPath: 'docs/security/05-launch-checklist.md',
    status: 'Pre-Launch Gate',
    summary: 'Written gate before real clients sign in—verifying all four documents are built, tested, and signed off.',
    checks: [
      {
        label: 'Security & Login rules built and tested',
        status: 'Verified',
        note: 'Automated unit/integration tests cover auth enforcement, lockout, token revocation, webhook secret verification, and Pilot risk gating.',
      },
      {
        label: 'Data deletion built and verified',
        status: 'Verified',
        note: 'Self-service DELETE /api/account clears server memory stores, Pilot state, and Supabase tables/storage when configured.',
      },
      {
        label: 'Production secrets & pen-test sign-off',
        status: 'Pre-Launch Action',
        note: 'Confirm all env vars in hosting Secrets (AGENT_AUTH_SECRET, N8N_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY) and record external pen-test results with zero open critical/high findings.',
      },
    ],
  },
];
