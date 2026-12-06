# HEIMDAL V2 — Architecture Overview

**Developer:** Tripple AI Solutions  
**Web Client & Server Runtime:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Express (`server.ts`, port `3000`)

---

## 1. High-Level System Architecture

```
Browser SPA (React 19 + Vite PWA)
 ├── AuthContext              ── Supabase OAuth / Session Storage
 ├── WorkspaceContext         ── Core V1 execution state (focus lock, priority tasks, ventures, units, habits, client projects)
 ├── HeimdalV2Context         ── Offline-first V2 unified store + sync queue + dual-theme + audit log
 ├── GoogleWorkspaceContext   ── Client-side Google Calendar & Tasks OAuth
 └── Views (12 Canonical V2 Modules + V1 Aliases)
        │
        ├── SSE / REST (/api/agent/chat, /api/agent/stream, /api/integrations/*)
        └── WebSocket (/api/agent/live)
        ▼
Express Backend (server.ts)
 ├── server/agentService.ts        ── Multi-provider routing (Gemini, NVIDIA NIM, Qwen, OpenAI, Anthropic, Groq, DeepSeek, Mistral, OpenRouter, Together, xAI, Fireworks, Custom)
 ├── server/orchestrator.ts        ── 7 Specialized Agent specs, L1-L4 governance, SSRF URL checks, Zod argument validation
 ├── server/agentTools.ts          ── Function calling schemas & unified system instructions
 └── server/integrationsRouter.ts  ── Status endpoint (/status), n8n trigger (/n8n/trigger), connector test (/test)
```

---

## 2. Core Modules & Routes

| Canonical Route | Legacy Alias(es) | Module | Key Capabilities |
| :--- | :--- | :--- | :--- |
| `command-center` | — | Command Center | Timezone-aware Morning/Evening Daily Briefings, Weighted Priority Matrix, Focus Lock, Domain Snapshots |
| `intelligence` | `agent` | AI Intelligence | 7 specialized agents, streaming SSE workspace, context attachment toggles, L1–L4 confirmation cards, categorized Memory Manager, usage ledger |
| `productivity` | `calendar-tasks` | Productivity & Calendar | Day/Week/Month/Agenda calendar with drag-and-drop, conflict detection, AI schedule proposals, Tasks, Google Sync & Alarms |
| `ventures` | `waitlist` | Ventures & Opportunity Intelligence | Portfolio KES rollup, extended venture profiles, 9-factor weighted idea scoring, 1-click Venture/Project conversions, Idea Waitlist Incubator |
| `clients` | — | Clients & 11-Stage CRM | 11-stage Kanban + Table CRM (`New prospect` → `Won` / `Lost` / `Follow-up later`), contact drawer, Activity & Communication log, AI CRM Copilot, V1 Client Projects + Scope Creep Radar |
| `finance` | — | Personal Finance | Multi-account ledger in **KES** primary currency (USD/EUR/GBP/UGX/TZS FX conversion), monthly budgets, savings goals, recurring schedules, CSV import with duplicate detection & CSV export |
| `learning` | `school` | Learning & Academic | Coursework units & deliverables, document/text extraction, SM-2 spaced-repetition flashcard review, practice quizzes, adaptive study planner |
| `wellness` | — | Personal Wellness | Gym workout logger (sets, reps, weight in kg, PR detection), exercise library, nutrition/hydration tracker, sleep/recovery logs, V1 3+3 split & habit triggers |
| `knowledge` | — | Knowledge Graph & Capture | Universal Capture Inbox (`Ctrl+Shift+C`), Markdown notes editor, interactive SVG node-edge Knowledge Graph |
| `automations` | — | Automations & Integrations | If-Trigger → Condition → Action workflow builder, idempotency-key execution log, SSRF-safe n8n dispatcher, live integration status checks |
| `analytics` | `history` | Growth, Analytics & Vault | Cross-module KPIs, SVG bar/donut/line charts, CSV & print/PDF export, Goals & Skills tracker, Periodic Reviews, Achievements Vault |
| `settings` | — | Settings & Governance | Dark/Light theme, timezone, KES/FX primary currency, working hours, L1–L4 AI tier controls, Priority & Idea scoring weights, sync queue/conflicts, audit log, full JSON backup |

---

## 3. Data & Sync Model

- **Local-First Persistence:** All V1 (`neural_track_*`) and V2 (`heimdal_v2_data_*`) records are stored in browser `localStorage` so UI mutations remain instantaneous offline.
- **Sync Queue & Conflict Handling:** Offline writes enqueue `SyncOperationRecord` entries (`pending` → `synced` / `conflict`). Conflicts surface in `OfflineIndicator` and `Settings -> Sync & Conflicts` with side-by-side Local vs Remote resolution.
- **Supabase Relational Schema:** Defined in `supabase/migrations/20261206_heimdal_v2.sql` with Row Level Security (`auth.uid() = user_id`) across normalized V2 tables.

---

## 4. Security & Governance Boundaries

1. **Zero Secret Exposure:** AI provider keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `NVIDIA_API_KEY`, etc.), GitHub, Telegram, WhatsApp, and n8n tokens live strictly in server `process.env`.
2. **AI Permission Levels (L1–L4):** Read tools run at L1+. Reversible tools require user confirmation at L1–L3 and auto-run at L4. Consequential actions (`create_client`, `update_lead_stage`, `create_venture`, etc.) always require explicit user confirmation.
3. **SSRF & Origin Protection:** External webhook & custom OpenAI endpoint URLs are validated by `validateExternalHttpUrl` (blocking localhost, RFC1918 private ranges, and link-local `169.254.*` unless `ALLOW_LOCAL_AI=true`).
