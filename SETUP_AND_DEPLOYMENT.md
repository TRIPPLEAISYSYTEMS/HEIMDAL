# HEIMDAL V2 — Setup & Deployment Guide

## 1. Prerequisites

- **Node.js:** `>= 20.x`
- **npm:** `>= 10.x`
- **Supabase Project (optional for cloud persistence):** URL + Anon Key (and Service Role Key if invoking backend admin tasks).
- **AI / Integration Keys (optional, server-side only):** Configure in `.env` or host secret manager per `.env.example`.

---

## 2. Local Development

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template
cp .env.example .env

# 3. Run unified Vite + Express development server on port 3000
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## 3. Environment Variables Reference

### Public Browser Variables (`VITE_*`)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase public anonymous key
- `VITE_GOOGLE_CLIENT_ID` — Google OAuth 2.0 Client ID (for client-side Google Calendar/Tasks sync)
- `VITE_AGENT_API_BASE` — External Express backend URL when frontend is served statically (e.g. GitHub Pages)
- `VITE_BASE_PATH` — Base path for static deployments (e.g. `/HEIMDAL/` on GitHub Pages; defaults to `/`)

### Server-Side Variables (Never prefix with `VITE_`)
- `PORT` — Server port (defaults to `3000`)
- `ALLOWED_ORIGIN` — Comma-separated allowed CORS/WebSocket origins (defaults to same-host origin checks + localhost in dev)
- `ALLOW_LOCAL_AI` — Set `"true"` to permit local Ollama / localhost n8n webhooks
- AI Provider keys: `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `QWEN_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`, `TOGETHER_API_KEY`, `XAI_API_KEY`, `FIREWORKS_API_KEY`, `CUSTOM_AI_BASE_URL`, `CUSTOM_AI_API_KEY`
- Integrations: `GITHUB_TOKEN`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_BUSINESS_TOKEN`, `N8N_WEBHOOK_BASE_URL`, `N8N_WEBHOOK_SECRET`

---

## 4. Verification, Tests & Production Build

```bash
# Type-check TypeScript across frontend & server
npx tsc --noEmit

# Lint TypeScript & React sources
npm run lint

# Run Vitest unit, integration, and end-to-end journey tests
npm test

# Build optimized production bundle (includes Vite PWA manifest, service worker, and 404.html)
npm run build

# Start production Node server (serves dist/ + /api/* + WebSocket /api/agent/live)
npm start
```

---

## 5. GitHub Pages Static Frontend Deployment (`trippleaisysytems.github.io/HEIMDAL`)

Because GitHub Pages serves static files without Node.js runtime execution:
1. Build with `VITE_BASE_PATH=/HEIMDAL/` and `VITE_AGENT_API_BASE=https://your-deployed-heimdal-backend.example.com`.
2. `vite.config.ts` automatically copies `dist/index.html` to `dist/404.html` so SPA subpaths and Supabase OAuth redirects resolve cleanly.
3. Configure `ALLOWED_ORIGIN=https://trippleaisysytems.github.io` on the hosted Node server so CORS & WebSocket requests from GitHub Pages succeed.
