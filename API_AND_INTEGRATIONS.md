# HEIMDAL V2 — API & Integrations Reference

All backend HTTP and WebSocket endpoints are served by `server.ts` on port `3000`.
Every `/api/agent/*`, `/api/ai/*`, and `/api/integrations/*` route requires a verified Supabase Bearer token (`Authorization: Bearer <jwt>`), rejects `X-Heimdal-Guest: true` / anonymous sessions (`403`), and enforces dual per-user + per-IP rate limiting.

---

## 1. Multi-Model AI & Orchestration Endpoints

| Method / Protocol | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Public liveness check (`ok`, `liveModel`, `authRequired`). |
| `GET` | `/api/agent/catalog` | Returns unified provider catalog, live-discovered models, free-tier statuses, quota snapshots, and `externalShortcuts`. |
| `POST` | `/api/agent/catalog/refresh` | Refreshes live model lists (`/models` / Ollama `/api/tags`) for supported providers or a single provider. |
| `GET` | `/api/agent/providers` | Lists providers and per-user configured/enabled/credential states without exposing secrets. |
| `POST` | `/api/agent/providers/toggle` | Enables or disables a provider for routing for the authenticated user. |
| `POST` | `/api/agent/providers/test` & `/api/agent/test-connection` | Executes a real lightweight inference ping against the requested provider and records latency/status. |
| `POST` | `/api/agent/ollama/config` | Validates and stores a safe per-user Ollama endpoint (`http://127.0.0.1`, private LAN/Tailscale with `ALLOW_LOCAL_AI=true`, or HTTPS tunnel) and discovers models. |
| `POST` | `/api/agent/route-preview` | Dry-runs `manual`, `auto_free`, or `auto_best` routing rules and returns `RouteSelectionExplanation` or actionable `excludedReasons`. |
| `POST` | `/api/agent/chat` | Executes a non-streaming multi-agent turn with automatic capability checks and verified-free fallback (when `auto_*`). |
| `POST` | `/api/agent/stream` | Streams genuine upstream SSE frames (`event: step`, `event: route`, `event: delta`, `event: result`, `event: error`) with `AbortController` propagation on disconnect. |
| `POST` | `/api/agent/compare` | Concurrently executes a prompt across 2–4 selected models with isolated per-model latency, usage, and error handling. |
| `GET` | `/api/agent/usage` | Returns per-user daily/monthly request counts, tokens, estimated cost, quota source confidence (`provider_reported` / `locally_estimated` / `unknown`), and recent error logs. |
| `POST` | `/api/agent/live/ticket` | Issues a short-lived single-use opaque WebSocket ticket (`45s` TTL) bound to the authenticated user. |
| `POST` | `/api/ai/tts` | Generates speech audio via Gemini TTS (`gemini-3.8-flash-lite-tts`) when `GEMINI_API_KEY` is configured. |
| `POST` | `/api/ai/transcribe` | Transcribes uploaded audio segments via Gemini (`gemini-3.5-transcribe`). |
| `WS` | `/api/agent/live` | Authenticated low-latency PCM audio & tool-call stream powered by `gemini-4-live` (connects via `?ticket=<opaque-ticket>` or Bearer header). |

### Disallowed Providers & Pricing Rules
- Requests specifying `provider: "openai"` are explicitly rejected with HTTP `400`.
- `Auto Free` considers only models with `freeTierStatus === 'verified_free'`. `Auto Best` defaults to a `$0` cost cap unless `allowPaidFallback: true` is opted into.
- `Manual` mode never silently switches providers or models when rate-limited, misconfigured, or lacking vision capability.
- No silent fallback is permitted once streamed delta tokens have already been sent to the client.

---

## 2. Integrations & Automation Endpoints (`/api/integrations`)

Implemented in `server/integrationsRouter.ts` behind `requireAuth`:

- **`GET /api/integrations/status`**: Returns non-secret credential readiness (`configured`, `oauth_client_ready`, `awaiting_credentials`).
- **`POST /api/integrations/n8n/trigger`**: Dispatches a JSON webhook payload to a configured n8n endpoint with `validateExternalHttpUrl` SSRF guard and optional `X-Webhook-Secret`.
- **`POST /api/integrations/test`**: Runs a live upstream check (`github`, `telegram`, `n8n`, etc.).

---

## 3. Google Workspace Integration

Handled exclusively client-side in `src/context/GoogleWorkspaceContext.tsx` using Google Identity Services (`src/lib/googleWorkspaceAuth.ts`) and Calendar/Tasks REST calls (`src/lib/googleWorkspaceApi.ts`). Explicit confirmation modal prompts precede Calendar/Task mutations.

---

## 4. Client AI Tool Governance

`server/orchestrator.ts` and `src/lib/aiOrchestratorClient.ts` classify every AI tool into:
- **Read (`read`):** Allowed across Levels 1–4 (`search_knowledge`, `retrieve_financial_summary`, `retrieve_workout_history`, etc.).
- **Reversible (`reversible`):** Queued for confirmation on Levels 1–3; auto-executed and audited on Level 4 (`create_task`, `create_note`, `schedule_event`, etc.).
- **Consequential (`consequential`):** Always queued as a `PendingToolApproval` card for explicit user approval (`create_client`, `update_lead_stage`, `create_venture`, etc.).
