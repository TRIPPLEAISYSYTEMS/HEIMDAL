# HEIMDAL V2 — API & Integrations Reference

All backend HTTP and WebSocket endpoints are served by `server.ts` on port `3000`.

---

## 1. AI & Orchestration Endpoints

| Method / Protocol | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/agent/providers` | Lists all 13 AI providers and whether their server environment API keys are configured (`configured: boolean`). |
| `POST` | `/api/agent/chat` | Executes a single synchronous multi-agent completion round with tool schemas and system context. |
| `POST` | `/api/agent/stream` | Streams orchestrated responses via Server-Sent Events (`event: step`, `event: delta`, `event: result`, `event: error`). |
| `POST` | `/api/ai/tts` | Generates speech audio via Gemini TTS (`gemini-3.8-flash-lite-tts`) when `GEMINI_API_KEY` is configured. |
| `POST` | `/api/ai/transcribe` | Transcribes uploaded audio segments via Gemini (`gemini-3.5-transcribe`). |
| `WS` | `/api/agent/live` | Bidirectional low-latency PCM audio & tool-call stream powered by `gemini-4-live`. |

---

## 2. Integrations & Automation Endpoints (`/api/integrations`)

Implemented in `server/integrationsRouter.ts`:

### `GET /api/integrations/status`
Returns real credential readiness without exposing any secrets:
- `configured`: Required server environment variable(s) are set.
- `oauth_client_ready`: Google client ID detected / OAuth workspace flow available.
- `awaiting_credentials`: Required env variable(s) are missing.

### `POST /api/integrations/n8n/trigger`
Dispatches a JSON webhook payload to a configured n8n endpoint (`N8N_WEBHOOK_BASE_URL` or explicit `webhookUrl`).
- Enforces `validateExternalHttpUrl` (HTTPS required, loopback & RFC1918 private IPs blocked unless `ALLOW_LOCAL_AI=true`).
- Attaches `X-Webhook-Secret` header when `N8N_WEBHOOK_SECRET` is configured.

### `POST /api/integrations/test`
Accepts `{ integrationId: "github" | "telegram" | "n8n" | ... }` and runs a live upstream check (`https://api.github.com/user` or `https://api.telegram.org/bot.../getMe`), returning `ok` and an honest diagnostic message.

---

## 3. Google Workspace Integration

Handled exclusively client-side in `src/context/GoogleWorkspaceContext.tsx` using Google Identity Services (`src/lib/googleWorkspaceAuth.ts`) and Calendar/Tasks REST calls (`src/lib/googleWorkspaceApi.ts`). Explicit confirmation modal prompts precede Calendar/Task mutations.

---

## 4. Client AI Tool Governance

`server/orchestrator.ts` and `src/lib/aiOrchestratorClient.ts` classify every AI tool into:
- **Read (`read`):** Allowed across Levels 1–4 (`search_knowledge`, `retrieve_financial_summary`, `retrieve_workout_history`, etc.).
- **Reversible (`reversible`):** Queued for confirmation on Levels 1–3; auto-executed and audited on Level 4 (`create_task`, `create_note`, `schedule_event`, etc.).
- **Consequential (`consequential`):** Always queued as a `PendingToolApproval` card for explicit user approval (`create_client`, `update_lead_stage`, `create_venture`, etc.).
