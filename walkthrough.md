# Security Summary

**Architecture**: Heimdal SPA (React 19 + TypeScript + Vite + Supabase Auth & PostgreSQL)

### Security Controls Verified
| Area | File | How It's Protected |
|---|---|---|
| Row-Level Security & Ownership Isolation | `supabase/schema.sql` | RLS enabled on `public.profiles` and `public.workspaces` (`auth.uid() = id` / `auth.uid() = user_id`), case-insensitive email claim verification (`lower(email) = lower(coalesce(auth.jwt()->>'email', email))`), and master-gate profile existence check on workspace writes. |
| Server-Authoritative Timestamps & Bounds | `supabase/schema.sql` | `trg_profiles_updated_at` and `trg_workspaces_updated_at` enforce server-side `now()` timestamps; `schema_version = 2` and `octet_length(payload::text) <= 950000` check constraints bound stored payloads. |
| Avatar URL Scheme Validation | `supabase/schema.sql`, `src/lib/workspaceSync.ts`, `src/components/TopBar.tsx`, `src/components/MobileNavBar.tsx` | PostgreSQL check constraint restricts `avatar_url` to `''` or `^https://`, and `safeHttpsUrl()` validates URLs before Supabase writes and UI `<img src>` rendering. |
| Post-Logout Local Cache Hygiene | `src/context/AuthContext.tsx`, `src/lib/offlineCache.ts` | `clearUserLocalData(uid)` clears user-scoped `localStorage` workspace mirrors and pending offline caches on explicit sign-out. |
| Untrusted Storage Deserialization & Payload Overflow | `src/lib/offlineCache.ts`, `src/lib/workspaceSync.ts` | `safeJsonParse()` drops `__proto__`, `constructor`, and `prototype` keys; `sanitizePersistedPayload()` rebuilds allowlisted fields across all entities; `enforceByteBudget()` enforces a 900 KB ceiling. |
| XSS & DOM Sinks | `src/views/*`, `src/components/*` | React JSX rendering is used throughout with zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `document.write` sinks. |
| Error Handling & Referrer Policy | `src/components/ErrorBoundary.tsx`, `index.html` | `ErrorBoundary` maps unexpected exceptions to a generic recovery message without exposing raw stack traces, and `index.html` sets `<meta name="referrer" content="strict-origin-when-cross-origin" />`. |
| Client Configuration & Secrets | `.env.example`, `src/lib/supabase.ts` | Only public Supabase URL and anon key (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are used client-side; no private service role keys exist in the repository. |
