# 05 — Launch Checklist

Final sign-off gate before real external clients sign in to production. Do not launch to paying clients until every box is verified with specific evidence.

## Release Readiness Checklist

- [x] **01 Security Rules**: Built and verified in code (`docs/security/01-security-rules.md`) — Zod/server validation, `scrypt` + SHA-256 hashing, per-account login lockout, timing-safe webhook verification, HSTS/security headers.
- [x] **02 Login Rules**: Built and verified across identity types (`docs/security/02-login-rules.md`) — guest denial (`403`), human JWT verification, agent token expiry & `POST /api/agent-auth/logout` revocation, paired device scoping.
- [x] **03 Data Rules**: Built including verified deletion (`docs/security/03-data-rules.md`) — no card numbers stored, `DELETE /api/account` clears agent records, Pilot devices/approvals/audit logs, invoices, preferences, and Supabase records/storage when configured.
- [ ] **04 Threat Map & Penetration Test**: Entry points mapped (`docs/security/04-threat-map.md`), **0 open internal critical/high issues**, **external authorized penetration test pending before onboarding external clients**.

## Production Operator Sign-Off (Complete Before External Launch)

- [ ] Set strong unique production secrets in the hosting Secrets manager:
  - `AGENT_AUTH_SECRET` (minimum 32 random characters)
  - `N8N_WEBHOOK_SECRET` (required in production — route returns `503` otherwise)
  - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - `GEMINI_API_KEY` (server-side only; never `VITE_`)
  - `ALLOWED_ORIGIN` set to the exact production origin(s)
- [ ] Confirm the **Supabase** database region matches the regions disclosed in `03-data-rules.md`.
- [ ] Confirm `NODE_ENV=production` so HSTS and strict webhook secret checks are active.
- [ ] Verify automated backup schedule and periodic dependency updates owner.
- [ ] Complete and attach results from an authorized pre-launch penetration test (target: **0 open critical/high issues**).
- [ ] Confirm the latest **Release Note** is updated in `src/data/releaseNotes.ts` whenever pushing updates to users.
