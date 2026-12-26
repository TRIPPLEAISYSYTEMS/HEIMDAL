# 01 — Security Rules

How HEIMDAL handles user input, keeps secrets out of source code, slows down brute-force sign-in attempts, protects stored data, and schedules maintenance updates.

## Checklist Answers

| Question | Answer in HEIMDAL |
| --- | --- |
| **Is every field checked on the server before anything is saved, not just in the browser?** | Yes. Express routes validate request bodies with **Zod** schemas (`AgentRegisterSchema`, `AgentLoginSchema`, `CustomModuleInputSchema`, `CustomToolInputSchema`, `UpdateCommsSchema`, `UnsubscribeEmailSchema`), provider ID allowlists, strict `MODEL_ID_PATTERN` regex checks, audio MIME allowlists (`ALLOWED_AUDIO_MIME_TYPES`), and base64 payload size caps (`<= 12 MB`). Client checks are convenience only. |
| **What happens when someone types code into a form instead of a message?** | UI rendering uses **React JSX escaping** rather than raw HTML injection sinks. Dynamic URLs are checked with `safeHttpsUrl` on the client and `validateExternalHttpUrl` on the server (blocking non-HTTP(S) schemes and private/metadata hosts). Webhook `workflowId` parameters are sanitized to `[a-zA-Z0-9._-]`. |
| **Where do passwords and keys live? Are any written into the code?** | Passphrases are never stored in plaintext—they are hashed per user with random 16-byte salts via **`crypto.scryptSync`**. Agent API keys (`hmd_agent_...`) and paired PC device tokens (`hdp_...`) are stored only as **SHA-256 hashes**. Server secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AGENT_AUTH_SECRET`, `N8N_WEBHOOK_SECRET`, M-Pesa credentials) are read strictly from environment variables (`process.env`), with `.env.example` containing blank placeholders only. |
| **How many wrong passwords before a login is slowed down or locked?** | Two layers apply: (1) IP-based rate limiting on `/api/agent-auth/register` and `/api/agent-auth/login` (15–30 requests per minute), and (2) **per-account progressive lockout** in `server/agentIdentity.ts`: after **5 failed attempts**, sign-in is locked for **30 seconds**, doubling on each subsequent failure up to **15 minutes** (HTTP `429` with `Retry-After`), cleared immediately on successful login. |
| **Is client data encrypted, and who installs updates, and how often?** | Traffic uses **HTTPS / WSS** in production with **HSTS (`Strict-Transport-Security`)**, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`. Cloud persistence delegates encryption-at-rest to the configured **Supabase** PostgreSQL/Storage project. The workspace operator (`TRIPPLEAISYSYTEMS` / deployment owner) installs dependency and runtime updates monthly and immediately for critical security advisories. Every pushed release publishes a user-visible **Release Note** (`src/data/releaseNotes.ts` and `GET /api/releases`). |

## Additional Hardening Controls

- `app.disable('x-powered-by')` prevents leaking framework signatures.
- Strict CORS origin checks (`isOriginAllowed`) block wildcard cross-origin access on authenticated API and WebSocket endpoints.
- Webhook secret checks (`/api/webhooks/n8n/:workflowId`) use **`crypto.timingSafeEqual`** and **fail closed (`503`) in production** if `N8N_WEBHOOK_SECRET` is unset.
- Note: This document describes safeguards implemented in code as of **v2.6.0**. Production deployments must supply secrets via the hosting secrets manager.
