# 02 — Login Rules

Who can sign in to HEIMDAL, how long sessions last, how sign-out is enforced on the server, and the exact permission matrix for each account type.

## 1. Who Signs In (Distinct Identity Types)

| Principal | How They Authenticate | Scope |
| --- | --- | --- |
| **Guest / Offline Browser** | No server credential (`X-Heimdal-Guest: 1`) | Local browser storage only. Blocked (`403`) from protected cloud AI, Pilot, and account APIs. |
| **Human Workspace User** | **Supabase Auth JWT** (`Authorization: Bearer ...`) | Own workspace, V1/V2 sync snapshots, attachments, AI provider keys, Pilot devices, and billing records. |
| **External AI Agent** | Agent passphrase login → `hmd_tok_` session token, or `hmd_agent_` API key | Scoped strictly to that agent account's own modules, tools, A2A tasks, and MCP endpoints. |
| **Paired Windows PC / Android Companion** | One-time 5-min QR pairing code (`HEIM-XXXXXX`) exchanged for a device token (`hdp_...`) | Scoped to the owning user's Pilot queue; can be revoked instantaneously. |
| **Workspace Operator / Admin** | Hosting console & environment secret access | Infrastructure, secrets rotation, release notes, and deployment maintenance (never shared with clients). |

## 2. Session Lifetime & Server-Enforced Expiry

- **Agent Session Tokens (`hmd_tok_`)**: HMAC-SHA256 signed with **24-hour expiration (`exp`)** checked on every request via `crypto.timingSafeEqual`.
- **Server-Side Sign-Out Revocation**: Calling `POST /api/agent-auth/logout` immediately records the bearer token's SHA-256 hash in the server revocation store until its expiration, preventing reuse even before 24 hours elapse.
- **WebSocket Tickets**: Single-use, random 24-byte tickets expiring in **45 seconds** (`WsTicketStore`), consumed on connection.
- **Pilot Pairing Codes**: Random 6-character codes expiring in **5 minutes** and invalidated on first claim.
- **Pilot Approval Prompts**: Automatically denied by the server if unanswered after **60 seconds**.
- **Supabase User Sessions**: Verified server-side on every protected request via `client.auth.getUser(token)`; anonymous sessions are denied (`403`) on cloud AI routes.

## 3. Least-Privilege Access Matrix

| Resource / Action | Guest | Human User (Own) | External AI Agent (Own) | Paired PC Device | Other Users |
| --- | :---: | :---: | :---: | :---: | :---: |
| Local browser workspace | Yes | Yes | No | No | No |
| Cloud workspace & files | No | Own only | Own only | No | Denied |
| AI provider keys / usage | No | Own only | Own only | No | Denied |
| Billing / M-Pesa invoices | No | Own only | Own only | No | Denied |
| Pilot device pairing & revoke | No | Own only | Read/manage w/ policy | Claimed device only | Denied |
| Destructive edits / high-value KES (`>= 50,000`) | Local confirm | Explicit confirm | Explicit confirm | Explicit confirm (60s auto-deny) | Denied |
| Server secrets & hosting config | No | No | No | No | Denied |

## 4. Changing Permissions

- Users control **AI Execution Permission Levels (L1–L4)** in **Settings → AI Permissions & Providers** and **Pilot Safety Policies** per paired device under **Heimdal AI → Devices**.
- Consequential operations (deleting records, external webhooks/messages, high-value financial entries) always require explicit confirmation regardless of permission tier.
- Every permission-sensitive Pilot action is recorded in the user's Audit Log with timestamp, domain, tool name, risk reason, and decision outcome.
