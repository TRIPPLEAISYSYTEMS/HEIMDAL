# Heimdal

Personal execution workspace combining daily non-negotiable focus, degree & study tracking, solo venture telemetry, client delivery & scope discipline, habit/training streaks, idea waitlisting, achievement ledger, and a unified multi-model AI workspace — backed by Supabase Auth (Email/Password + Google OAuth), Supabase PostgreSQL cloud sync, and an Express AI orchestration server (`server.ts`).

## Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Three.js interactive constellation backdrop, Vite PWA
- **Backend Server (`server.ts`)**: Express + WebSocket (`ws`) proxy enforcing Supabase JWT authentication, dual per-user/per-IP rate limiting, server-only AI provider secrets, genuine upstream SSE streaming, free-tier routing (`Auto Free`, `Manual`, `Auto Best`), live model discovery, and multi-model comparison
- **Auth & Persistence**: Supabase Auth + Supabase PostgreSQL (`supabase/schema.sql`, `supabase/migrations/20261206_heimdal_v2.sql`, `supabase/migrations/20261207_multi_model_ai.sql`) with Row-Level Security and offline caching

## Supabase Setup

1. Create a project at [supabase.com](https://supabase.com).
2. In Supabase **SQL Editor**, run in order:
   - `supabase/schema.sql`
   - `supabase/migrations/20261206_heimdal_v2.sql`
   - `supabase/migrations/20261207_multi_model_ai.sql`
3. In **Authentication → Providers**, enable **Email** and **Google**.
4. In **Authentication → URL Configuration**:
   - Set **Site URL** to your live URL (e.g. `https://<username>.github.io/HEIMDAL/` or your full-stack app URL).
   - Add redirect URLs for local dev (`http://localhost:3000/`) and production.
5. Copy `.env.example` to `.env` for local development and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and at least one server-side AI provider key (e.g. `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, `CEREBRAS_API_KEY`, or `OLLAMA_BASE_URL`).

## Local Development

```bash
npm install
npm run dev
```

Runs unified frontend + Express API + WebSocket server at `http://localhost:3000`.

### Checks

```bash
npm run lint   # TypeScript type-check
npm test       # Vitest unit & integration test suite
npm run build  # Production frontend bundle -> dist/
npm start      # Production Node 22+ server (node server.ts)
```

## Hosting & Deployment

- **Full-Stack Deployment (Recommended)**: Deploy `server.ts` on Node.js `>= 22` (`npm run build && npm start`) on Render, Railway, Fly.io, or Cloud Run so `/api/agent/*`, `/api/integrations/*`, WebSocket `/api/agent/live`, and `dist/` are served from one origin.
- **GitHub Pages Static Frontend**: GitHub Pages (`.github/workflows/deploy.yml`) serves only the static Vite SPA without a Node runtime. Set `VITE_AGENT_API_BASE` to your hosted Express backend URL and configure `ALLOWED_ORIGIN` on that backend to permit GitHub Pages requests. See `SETUP_AND_DEPLOYMENT.md` for details.
