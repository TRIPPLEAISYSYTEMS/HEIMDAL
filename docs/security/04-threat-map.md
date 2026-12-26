# 04 — Threat Map

All major entry points into HEIMDAL, concrete abuse questions, implemented safeguards, residual risk rating, and the pre-launch penetration test gate.

## 1. Entry Points & Risk Ratings

| Way In | Abuse Scenario | Current Control in HEIMDAL | Residual Risk |
| --- | --- | --- | :---: |
| **Login Page / `/api/agent-auth/login`** | Password guessing / credential stuffing | `scrypt` hashing + timing-safe compare, IP rate limit (`15–30/min`), **per-account progressive lockout** (5 failures → 30s up to 15m), non-enumerating errors, server-side logout revocation. | **Low** |
| **Contact, Capture & Chat Forms** | Code/XSS injection or oversized payloads | React text escaping, Zod length/format validation, URL scheme validation (`http:`/`https:` only), `25 MB` JSON cap, strict model/provider allowlists. | **Low** |
| **File & Audio Uploads** | Malicious MIME types or oversized payloads | Audio transcription checks `ALLOWED_AUDIO_MIME_TYPES`, validates base64 characters, and enforces a `12 MB` cap. Attachments preview safely without executing scripts. | **Medium** *(add malware scan if hosting public multi-tenant uploads)* |
| **Admin / Settings & Pilot Approvals** | Unauthorized privilege escalation or accidental destructive actions | Protected by verified bearer JWT/agent key; Pilot risky actions require explicit human confirmation with Before/After diffs and **60s auto-deny**; Emergency Stop cancels active queues. | **Low–Medium** |
| **REST & WebSocket APIs (`/api/*`, `/api/pilot/ws`)** | Cross-origin hijack, unauthenticated calls, replay | Strict origin check (`isOriginAllowed`), no wildcard CORS on authenticated endpoints, single-use 45s WS tickets, `2 MB` WS frame cap, dual per-user/per-IP rate limiters. | **Low** |
| **Inbound Webhooks (`/api/webhooks/n8n/:workflowId`)** | Forged automation triggers | `crypto.timingSafeEqual` secret comparison, **fails closed (`503`) in production** if `N8N_WEBHOOK_SECRET` is unset, strict `workflowId` sanitization. | **Low** |
| **Windows PC Companion (`heimdal-pilot`)** | Compromised token or unintended desktop action | 5-min pairing code, SHA-256 hashed `hdp_` token, instant revocation, local Voice ID filtering, risk-gated confirmations, local Ollama option for private frames. | **Medium** *(client-device trust)* |

## 2. Pre-Launch Penetration Testing Policy

> **Required order:** Threat map → Authorized penetration test → Fix open issues → Launch → First external clients.

| Item | Status |
| --- | --- |
| Internal static review & automated security/routing tests | **Complete (v2.6.0)** |
| Open critical/high issues from internal code check | **0 open** |
| Independent authorized external penetration test | **Pending (required before onboarding external paying clients)** |
| Production environment secrets audit | **Pending (owner must verify before deploy)** |

When an external penetration test is completed, record the tester/firm, test date, scope, findings count, remediation PRs, and re-test confirmation here before removing the **Pre-Launch Action** status.
