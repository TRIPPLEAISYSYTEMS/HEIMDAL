# HEIMDAL V2 — Database Migrations & Persistence Guide

## 1. Migration Location

Normalized PostgreSQL / Supabase schema migration files (apply in chronological order):
- `/supabase/migrations/20261206_heimdal_v2.sql`
- `/supabase/migrations/20261207_multi_model_ai.sql` (non-destructive extension for multi-model routing, free-tier metadata, capabilities, attribution, and quota confidence)
- `/supabase/migrations/20261208_v2_workspace_sync.sql` (full V2 cloud snapshot persistence across devices and deployments + safe `workspaces` payload headroom)

---

## 2. Applying the Migration to Supabase

### Option A — Supabase CLI
```bash
supabase db push
```
Or run directly against a PostgreSQL connection string:
```bash
psql "$DATABASE_URL" -f supabase/migrations/20261206_heimdal_v2.sql
psql "$DATABASE_URL" -f supabase/migrations/20261207_multi_model_ai.sql
psql "$DATABASE_URL" -f supabase/migrations/20261208_v2_workspace_sync.sql
```

### Option B — Supabase Dashboard SQL Editor
1. Open your Supabase project -> **SQL Editor**.
2. Paste and execute `/supabase/migrations/20261206_heimdal_v2.sql`, `/supabase/migrations/20261207_multi_model_ai.sql`, and `/supabase/migrations/20261208_v2_workspace_sync.sql`.
3. Execute the scripts. All migrations are written idempotently (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE POLICY` guards) so re-running safely preserves existing data.

---

## 3. Core Tables Provisioned

- **`user_preferences`** — Dual-theme preference (`dark`/`light`), timezone, primary currency (`KES` default), working hours, AI L1–L4 permission level, default agent, priority weights, and 9-factor idea weights.
- **`task_priority_meta`** — Urgency, importance, strategic relevance, due dates, dependencies, and manual tier overrides linked to workspace tasks.
- **`focus_sessions` & `daily_briefings`** — Focus timer logs, distraction notes, AI summaries, and morning/evening timezone briefings.
- **`ai_conversations`, `ai_memories`, `ai_usage_logs`** — Persistent agent threads, categorized memory items with confidence/relevance, and provider token/cost accounting.
- **`capture_items`, `notes`, `knowledge_nodes`, `knowledge_edges`** — Universal Capture inbox items, Markdown notes, and knowledge graph entities/relationships.
- **`calendar_events`** — Multi-view calendar events with recurrence and source (`heimdal` / `google` / `ai_proposed`).
- **`venture_profiles`, `opportunities`** — Extended venture metadata (financials in KES, risks, team, goals, meetings) and 9-factor opportunity records.
- **`crm_contacts`, `crm_activities`, `crm_communications`** — 11-stage CRM pipeline records, contact timelines, and draft/sent outreach records.
- **`financial_accounts`, `finance_transactions`, `finance_budgets`, `finance_goals`** — KES-normalized financial ledger, budgets, and savings targets.
- **`learning_resources`, `flashcards`, `quizzes`** — Uploaded document extracts, SM-2 flashcard state (`ease_factor`, `interval_days`, `repetitions`, `next_review_at`), and graded quiz attempts.
- **`workout_sessions`, `body_measurements`, `nutrition_entries`, `sleep_logs`** — Kg workout sets/PRs, anthropometric trends, macros/hydration, and recovery logs.
- **`goals`, `skills`, `periodic_reviews`** — Long-term OKRs/milestones, skill proficiency tracking, and weekly/monthly/quarterly/annual reviews.
- **`automation_workflows`, `audit_logs`, `notifications`** — Event-triggered workflows, permission audit trails, and persistent alerts.

---

## 4. Row Level Security (RLS)

All tables enforce `ENABLE ROW LEVEL SECURITY` scoped to `auth.uid() = user_id` so authenticated users read and mutate strictly their own rows when using client-side Supabase keys.
