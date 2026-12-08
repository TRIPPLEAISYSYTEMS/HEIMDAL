# HEIMDAL V2 — Setup & Deployment Guide

## 1. Prerequisites

- **Node.js:** `>= 22.x` (required for `npm start` executing `node server.ts` natively with TypeScript type stripping)
- **npm:** `>= 10.x`
- **Supabase Project:** URL + Anon Key + Service Role Key (backend JWT verification in `server/ai/authMiddleware.ts` verifies incoming `Authorization: Bearer <token>` requests against Supabase Auth)
- **Server-Side AI Keys:** Configure one or more keys in `.env` or your host secret manager per `.env.example`.

---

## 2. Local Development

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template
cp .env.example .env

# 3. Configure Supabase and at least one AI provider key in .env
# 4. Run unified Vite + Express development server on port 3000
npm run dev
```

Open `http://localhost:3000` in your browser. Guest mode lets you browse offline/local workspace tools, while authenticated Supabase sessions unlock all `/api/agent/*`, `/api/ai/*`, `/api/integrations/*`, and WebSocket Live Voice endpoints.

---

## 3. Environment Variables Reference

### Public Browser Variables (`VITE_*`)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase public anonymous key
- `VITE_GOOGLE_CLIENT_ID` — Google OAuth 2.0 Client ID (client-side Google Calendar/Tasks sync)
- `VITE_AGENT_API_BASE` — External Express backend URL when frontend is served statically (e.g. GitHub Pages)
- `VITE_BASE_PATH` — Base path for static deployments (e.g. `/HEIMDAL/` on GitHub Pages; defaults to `/`)

### Server-Side Variables (Never prefix with `VITE_`)
- `PORT` — Server port (defaults to `3000`)
- `ALLOWED_ORIGIN` — Comma-separated allowed CORS/WebSocket origins (defaults to same-host origin checks + localhost in dev)
- `SUPABASE_URL` — Supabase project URL for server-side token verification (falls back to `VITE_SUPABASE_URL` if unset)
- `SUPABASE_SERVICE_ROLE_KEY` — Service role key for server-side JWT validation and AI usage persistence
- `ALLOW_LOCAL_AI` — Set `"true"` to permit local/LAN Ollama endpoints and localhost n8n webhooks
- **Priority 1 Free & Low-Cost Providers:** `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, `CEREBRAS_API_KEY`
- **Priority 2 & Local Providers:** `HUGGINGFACE_API_KEY`, `OLLAMA_BASE_URL`
- **Optional Paid/Credit-Based Providers:** `NVIDIA_API_KEY`, `QWEN_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `MISTRAL_API_KEY`, `TOGETHER_API_KEY`, `XAI_API_KEY`, `FIREWORKS_API_KEY`, `CUSTOM_AI_BASE_URL`, `CUSTOM_AI_API_KEY`
- **Integrations:** `GITHUB_TOKEN`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_BUSINESS_TOKEN`, `N8N_WEBHOOK_BASE_URL`, `N8N_WEBHOOK_SECRET`

> **Note:** OpenAI API integration is intentionally disabled and rejected server-side. Consumer accounts (ChatGPT Web, Gemini Web, Claude Web) appear only as external new-tab links.

---

## 4. Database Migrations

Apply SQL migrations in order via Supabase SQL Editor or `supabase db push`:
1. `supabase/schema.sql`
2. `supabase/migrations/20261206_heimdal_v2.sql`
3. `supabase/migrations/20261207_multi_model_ai.sql` (non-destructive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` extending `ai_providers`, `ai_models`, `ai_conversations`, `ai_messages`, and `ai_usage_records`).
4. `supabase/migrations/20261208_v2_workspace_sync.sql` (full V2 workspace snapshot table `public.heimdal_v2_snapshots` with RLS + realtime sync).

---

## 5. Verification, Tests & Production Build

```bash
# Type-check TypeScript across frontend & server
npm run lint

# Run Vitest unit, security, routing, and HTTP/WS integration tests
npm test

# Build optimized production bundle (dist/ + PWA + 404.html)
npm run build

# Start production Node server (serves dist/ + /api/* + WebSocket /api/agent/live)
npm start
```

---

## 6. Deployment Topologies

### Option A: Full-Stack Node Host (Render / Railway / Fly.io / Cloud Run)
1. Provision Node `>= 22.x`.
2. Set build command `npm install && npm run build` and start command `npm start` (`node server.ts`).
3. Add server secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, etc.) and build-time `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.

### Option B: GitHub Pages Static Frontend + Hosted Backend (`trippleaisysytems.github.io/HEIMDAL`)
Because GitHub Pages serves only static files with no Node.js backend:
1. Build frontend with `VITE_BASE_PATH=/HEIMDAL/` and `VITE_AGENT_API_BASE=https://your-deployed-heimdal-backend.example.com`.
2. Configure `ALLOWED_ORIGIN=https://trippleaisysytems.github.io` on the hosted Node server so CORS & WebSocket requests from GitHub Pages succeed.
3. For local Ollama when frontend/backend are hosted remotely, expose Ollama over HTTPS (e.g., Tailscale Funnel or Cloudflare Tunnel) rather than plain `127.0.0.1` HTTP, or run HEIMDAL locally via `npm run dev`.
