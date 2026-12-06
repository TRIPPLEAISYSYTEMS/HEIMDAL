-- HEIMDAL V2 Database Migration (Idempotent & Non-Destructive)
-- Preserves existing public.profiles, public.workspaces, public.agent_conversations, and workspace-attachments.
-- Adds normalized tables across CORE, AI, PRODUCTIVITY, KNOWLEDGE, BUSINESS, CRM, FINANCE, LEARNING, WELLNESS, IDEAS, and INTEGRATIONS with strict Row Level Security.

create extension if not exists pgcrypto;

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- CORE
-- ============================================================================

create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'god' check (theme in ('dark', 'light', 'god')),
  timezone text not null default 'Africa/Nairobi',
  primary_currency text not null default 'KES' check (char_length(primary_currency) between 3 and 8),
  working_hours_start text not null default '08:00',
  working_hours_end text not null default '18:00',
  ai_permission_level integer not null default 3 check (ai_permission_level between 1 and 4),
  default_agent_id text not null default 'executive',
  sidebar_collapsed boolean not null default false,
  priority_weights jsonb not null default '{}'::jsonb,
  idea_evaluation_weights jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_label text not null default 'Web Session',
  device_info text not null default '',
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_sessions_user_id_idx on public.user_sessions(user_id, last_seen_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) <= 240),
  message text not null default '',
  category text not null default 'system',
  severity text not null default 'info' check (severity in ('info', 'success', 'warning', 'critical')),
  action_route text not null default '',
  entity_id text not null default '',
  read_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_id_idx on public.notifications(user_id, created_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor text not null default 'user' check (actor in ('user', 'ai', 'agent', 'automation', 'system')),
  action text not null check (char_length(action) <= 160),
  resource_type text not null default '',
  resource_id text not null default '',
  permission_level integer,
  status text not null default 'success' check (status in ('success', 'denied', 'failed', 'pending_approval')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_user_id_idx on public.audit_logs(user_id, created_at desc);

-- ============================================================================
-- AI & MULTI-AGENT SYSTEM
-- ============================================================================

create table if not exists public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider_key text not null,
  display_name text not null,
  base_url text not null default '',
  is_enabled boolean not null default true,
  is_local boolean not null default false,
  last_tested_at timestamptz,
  last_status text not null default 'untested',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, provider_key)
);

create table if not exists public.ai_models (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider_id uuid references public.ai_providers(id) on delete cascade,
  model_id text not null,
  display_name text not null,
  input_cost_per_1m numeric(10,4) not null default 0,
  output_cost_per_1m numeric(10,4) not null default 0,
  supports_streaming boolean not null default true,
  supports_tools boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'New Intelligence Thread' check (char_length(title) <= 200),
  agent_id text not null default 'executive',
  provider_key text not null default 'gemini',
  model_id text not null default '',
  attached_context jsonb not null default '[]'::jsonb,
  excluded_context jsonb not null default '[]'::jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_conversations_user_idx on public.ai_conversations(user_id, updated_at desc);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'tool')),
  agent_id text not null default 'executive',
  content text not null default '',
  sources jsonb not null default '[]'::jsonb,
  tool_calls jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  token_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_conv_idx on public.ai_messages(conversation_id, created_at asc);

create table if not exists public.ai_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in (
    'user_preferences', 'long_term_goals', 'active_projects',
    'business_information', 'important_contacts', 'decisions',
    'ongoing_plans', 'frequent_workflows', 'historical_context'
  )),
  title text not null check (char_length(title) <= 200),
  content text not null,
  source_ref text not null default '',
  confidence numeric(4,3) not null default 0.85 check (confidence >= 0 and confidence <= 1),
  relevance numeric(4,3) not null default 0.80 check (relevance >= 0 and relevance <= 1),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_memory_user_cat_idx on public.ai_memory(user_id, category, updated_at desc);

create table if not exists public.ai_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  agent_key text not null,
  name text not null,
  role_description text not null default '',
  preferred_provider text not null default 'gemini',
  preferred_model text not null default '',
  max_permission_level integer not null default 3 check (max_permission_level between 1 and 4),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, agent_key)
);

create table if not exists public.ai_agent_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete set null,
  orchestration_id text not null default '',
  agent_key text not null,
  status text not null check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  summary text not null default '',
  steps jsonb not null default '[]'::jsonb,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_tool_registry (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tool_name text not null,
  category text not null default 'read',
  min_permission_level integer not null default 1 check (min_permission_level between 1 and 4),
  requires_confirmation boolean not null default false,
  enabled boolean not null default true,
  unique(user_id, tool_name)
);

create table if not exists public.ai_tool_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tool_name text not null,
  agent_key text not null default 'executive',
  args jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  approved_by_user boolean not null default false,
  status text not null check (status in ('executed', 'pending_confirmation', 'rejected', 'denied', 'failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider_key text not null,
  model_id text not null,
  agent_key text not null default 'executive',
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  estimated_cost_usd numeric(12,6) not null default 0,
  latency_ms integer not null default 0,
  status text not null default 'ok',
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_idx on public.ai_usage_records(user_id, created_at desc);

create table if not exists public.daily_briefings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  briefing_date date not null,
  period text not null check (period in ('morning', 'evening')),
  timezone text not null default 'Africa/Nairobi',
  title text not null,
  content_markdown text not null,
  metrics_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(user_id, briefing_date, period)
);

-- ============================================================================
-- PRODUCTIVITY
-- ============================================================================

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venture_id uuid,
  title text not null check (char_length(title) <= 240),
  description text not null default '',
  domain text not null default 'General',
  status text not null default 'active' check (status in ('planned', 'active', 'paused', 'completed', 'archived')),
  priority_tier text not null default 'medium' check (priority_tier in ('critical', 'high', 'medium', 'low')),
  due_date date,
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  member_name text not null,
  role text not null default 'contributor',
  created_at timestamptz not null default now()
);

create table if not exists public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  due_date date,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null check (char_length(title) <= 240),
  description text not null default '',
  tag text not null default 'Deep Focus',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'blocked', 'completed', 'archived')),
  priority_tier text not null default 'medium' check (priority_tier in ('critical', 'high', 'medium', 'low')),
  urgency integer not null default 3 check (urgency between 1 and 5),
  importance integer not null default 3 check (importance between 1 and 5),
  strategic_relevance integer not null default 3 check (strategic_relevance between 1 and 5),
  estimated_minutes integer not null default 30 check (estimated_minutes >= 1),
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_user_status_idx on public.tasks(user_id, status, due_at);

create table if not exists public.task_subtasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  title text not null,
  completed boolean not null default false,
  sort_order integer not null default 0
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  domain text not null default 'Personal',
  target_date date,
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  success_criteria text not null default '',
  milestones jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'achieved', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  trigger_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'ringing', 'dismissed', 'completed')),
  entity_type text not null default '',
  entity_id text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  start_at timestamptz not null,
  end_at timestamptz not null,
  all_day boolean not null default false,
  recurrence_rule text not null default '',
  source text not null default 'heimdal' check (source in ('heimdal', 'google', 'ai_proposed')),
  external_event_id text not null default '',
  reminder_minutes integer not null default 15,
  linked_task_id uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists calendar_events_user_time_idx on public.calendar_events(user_id, start_at);

create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  objective text not null,
  mode text not null default 'pomodoro' check (mode in ('pomodoro', 'custom', 'deep_work')),
  planned_minutes integer not null default 25,
  actual_minutes integer not null default 0,
  interruptions integer not null default 0,
  distraction_log jsonb not null default '[]'::jsonb,
  notes text not null default '',
  ai_summary text not null default '',
  status text not null default 'completed' check (status in ('active', 'paused', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

-- ============================================================================
-- KNOWLEDGE & UNIVERSAL CAPTURE
-- ============================================================================

create table if not exists public.capture_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  input_type text not null check (input_type in ('text', 'voice', 'image', 'screenshot', 'pdf', 'document', 'link', 'code', 'audio')),
  raw_content text not null default '',
  extracted_text text not null default '',
  source_url text not null default '',
  ai_category text not null default 'Other',
  ai_confidence numeric(4,3) not null default 0,
  suggested_tags jsonb not null default '[]'::jsonb,
  suggested_action text not null default '',
  status text not null default 'unprocessed' check (status in ('unprocessed', 'suggested', 'approved', 'archived')),
  routed_entity_type text not null default '',
  routed_entity_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  content text not null default '',
  category text not null default 'Reference',
  pinned boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  mime_type text not null default 'text/plain',
  size_bytes bigint not null default 0,
  storage_path text not null default '',
  extracted_text text not null default '',
  summary text not null default '',
  domain text not null default 'Knowledge',
  entity_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  chunk_index integer not null,
  page_or_section text not null default '',
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.knowledge_entities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  entity_type text not null check (entity_type in (
    'person', 'organization', 'venture', 'project', 'task',
    'document', 'note', 'conversation', 'opportunity', 'decision'
  )),
  external_ref_id text not null default '',
  label text not null,
  summary text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.knowledge_relationships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_entity_id uuid not null references public.knowledge_entities(id) on delete cascade,
  target_entity_id uuid not null references public.knowledge_entities(id) on delete cascade,
  relationship_type text not null default 'related_to',
  weight numeric(4,2) not null default 1.0,
  created_at timestamptz not null default now()
);

create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  color text not null default '#22D3EE',
  unique(user_id, name)
);

create table if not exists public.record_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  record_type text not null,
  record_id text not null
);

-- ============================================================================
-- BUSINESS & VENTURES
-- ============================================================================

create table if not exists public.ventures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  industry text not null default '',
  stage text not null default 'building',
  website text not null default '',
  location text not null default '',
  currency text not null default 'KES',
  founding_date date,
  objectives text not null default '',
  target_market text not null default '',
  products_services text not null default '',
  status text not null default 'active' check (status in ('active', 'paused', 'launched', 'archived')),
  risks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.venture_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  member_name text not null,
  role text not null default '',
  email text not null default ''
);

create table if not exists public.venture_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  title text not null,
  target_value numeric(14,2),
  current_value numeric(14,2) default 0,
  due_date date,
  status text not null default 'active'
);

create table if not exists public.venture_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  period_label text not null,
  revenue numeric(14,2) not null default 0,
  expenses numeric(14,2) not null default 0,
  outstanding_payments numeric(14,2) not null default 0,
  leads_count integer not null default 0,
  customers_count integer not null default 0,
  recorded_at timestamptz not null default now()
);

create table if not exists public.venture_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  title text not null,
  due_date date,
  completed boolean not null default false
);

create table if not exists public.venture_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  title text not null,
  doc_type text not null default 'note',
  content text not null default ''
);

-- ============================================================================
-- CRM & CLIENT PIPELINE
-- ============================================================================

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  industry text not null default '',
  website text not null default '',
  location text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  name text not null,
  organization_name text not null default '',
  job_title text not null default '',
  email text not null default '',
  phone text not null default '',
  website text not null default '',
  location text not null default '',
  industry text not null default '',
  lead_source text not null default '',
  assigned_venture_id uuid references public.ventures(id) on delete set null,
  relationship_owner text not null default 'Operator',
  notes text not null default '',
  tags jsonb not null default '[]'::jsonb,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  sort_order integer not null,
  is_won boolean not null default false,
  is_lost boolean not null default false
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  venture_id uuid references public.ventures(id) on delete set null,
  title text not null,
  stage_name text not null default 'New prospect',
  estimated_value numeric(14,2) not null default 0,
  currency text not null default 'KES',
  next_follow_up_at date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  title text not null,
  stage text not null default 'Proposal sent',
  value numeric(14,2) not null default 0,
  currency text not null default 'KES',
  probability integer not null default 50 check (probability between 0 and 100),
  expected_close_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.client_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  activity_type text not null,
  summary text not null,
  occurred_at timestamptz not null default now()
);

create table if not exists public.communications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete cascade,
  channel text not null check (channel in ('email', 'call', 'whatsapp', 'telegram', 'meeting', 'other')),
  direction text not null check (direction in ('inbound', 'outbound', 'draft')),
  subject text not null default '',
  body text not null default '',
  approved_by_user boolean not null default false,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  title text not null,
  amount numeric(14,2) not null default 0,
  currency text not null default 'KES',
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  content text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  venture_id uuid references public.ventures(id) on delete set null,
  title text not null,
  scheduled_at timestamptz not null,
  notes text not null default '',
  transcript_summary text not null default '',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- FINANCE & CASH-FLOW (KES primary, multi-currency)
-- ============================================================================

create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  account_type text not null check (account_type in ('cash', 'bank', 'mobile_money', 'savings', 'investment')),
  currency text not null default 'KES',
  balance numeric(14,2) not null default 0,
  institution text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transaction_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('income', 'expense', 'transfer')),
  unique(user_id, name, kind)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid references public.financial_accounts(id) on delete set null,
  target_account_id uuid references public.financial_accounts(id) on delete set null,
  venture_id uuid references public.ventures(id) on delete set null,
  tx_type text not null check (tx_type in ('income', 'expense', 'transfer', 'refund')),
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'KES',
  amount_primary_kes numeric(14,2) not null default 0,
  category text not null default 'General',
  description text not null default '',
  notes text not null default '',
  payment_status text not null default 'paid' check (payment_status in ('paid', 'pending', 'overdue', 'reconciled')),
  is_recurring boolean not null default false,
  reconciled boolean not null default false,
  external_ref text not null default '',
  tx_date date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists transactions_user_date_idx on public.transactions(user_id, tx_date desc);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null,
  month_key text not null,
  limit_amount numeric(14,2) not null check (limit_amount >= 0),
  currency text not null default 'KES',
  alert_threshold_pct integer not null default 80,
  unique(user_id, category, month_key)
);

create table if not exists public.financial_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  target_amount numeric(14,2) not null,
  current_amount numeric(14,2) not null default 0,
  currency text not null default 'KES',
  target_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  account_id uuid references public.financial_accounts(id) on delete set null,
  title text not null,
  tx_type text not null check (tx_type in ('income', 'expense', 'transfer')),
  amount numeric(14,2) not null,
  currency text not null default 'KES',
  category text not null default 'Subscriptions',
  cadence text not null default 'monthly' check (cadence in ('weekly', 'monthly', 'quarterly', 'annual')),
  next_due_date date not null,
  active boolean not null default true
);

-- ============================================================================
-- LEARNING & ACADEMICS
-- ============================================================================

create table if not exists public.academic_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  institution text not null default '',
  code text not null default '',
  title text not null,
  credits integer not null default 3,
  grade_pct numeric(5,2) not null default 0,
  exam_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.academic_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete cascade,
  title text not null
);

create table if not exists public.academic_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete cascade,
  subject_id uuid references public.academic_subjects(id) on delete set null,
  title text not null,
  mastery_pct integer not null default 0 check (mastery_pct between 0 and 100),
  weak_area boolean not null default false
);

create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete set null,
  topic_id uuid references public.academic_topics(id) on delete set null,
  duration_minutes integer not null default 30,
  notes text not null default '',
  studied_at timestamptz not null default now()
);

create table if not exists public.study_resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete set null,
  document_id uuid references public.documents(id) on delete set null,
  title text not null,
  summary text not null default '',
  chapters jsonb not null default '[]'::jsonb,
  concepts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete set null,
  topic_id uuid references public.academic_topics(id) on delete set null,
  front text not null,
  back text not null,
  source_ref text not null default '',
  ease_factor numeric(4,2) not null default 2.50,
  interval_days integer not null default 0,
  repetitions integer not null default 0,
  next_review_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete set null,
  title text not null,
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  score_pct numeric(5,2) not null default 0,
  answers jsonb not null default '[]'::jsonb,
  attempted_at timestamptz not null default now()
);

create table if not exists public.learning_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.academic_courses(id) on delete cascade,
  accuracy_pct numeric(5,2) not null default 0,
  total_study_minutes integer not null default 0,
  topics_covered integer not null default 0,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- WELLNESS & FITNESS
-- ============================================================================

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  muscle_group text not null default 'Full Body',
  equipment text not null default 'Barbell',
  is_custom boolean not null default true
);

create table if not exists public.workout_programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  schedule jsonb not null default '[]'::jsonb
);

create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid references public.workout_programs(id) on delete set null,
  title text not null,
  duration_minutes integer not null default 45,
  total_volume_kg numeric(10,2) not null default 0,
  notes text not null default '',
  performed_at timestamptz not null default now()
);

create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  exercise_name text not null,
  set_number integer not null default 1,
  reps integer not null default 8,
  weight_kg numeric(7,2) not null default 0,
  rest_seconds integer not null default 90,
  is_pr boolean not null default false
);

create table if not exists public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  weight_kg numeric(6,2) not null,
  body_fat_pct numeric(5,2),
  waist_cm numeric(6,2),
  chest_cm numeric(6,2),
  notes text not null default '',
  measured_at date not null default current_date
);

create table if not exists public.nutrition_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'hydration')),
  food_name text not null,
  calories integer not null default 0,
  protein_g numeric(6,1) not null default 0,
  carbs_g numeric(6,1) not null default 0,
  fats_g numeric(6,1) not null default 0,
  water_ml integer not null default 0,
  logged_at date not null default current_date
);

create table if not exists public.habit_definitions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  kind text not null default 'build' check (kind in ('build', 'quit')),
  target_label text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  habit_id uuid not null references public.habit_definitions(id) on delete cascade,
  logged_date date not null default current_date,
  outcome text not null check (outcome in ('completed', 'craving_resisted', 'missed'))
);

create table if not exists public.sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  hours_slept numeric(4,2) not null,
  quality_score integer not null default 7 check (quality_score between 1 and 10),
  recovery_notes text not null default '',
  is_rest_day boolean not null default false,
  logged_date date not null default current_date
);

-- ============================================================================
-- IDEAS & OPPORTUNITY INTELLIGENCE
-- ============================================================================

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  problem text not null default '',
  solution text not null default '',
  target_market text not null default '',
  revenue_model text not null default '',
  estimated_capital numeric(14,2) not null default 0,
  required_resources text not null default '',
  skills_required text not null default '',
  competition text not null default '',
  risks text not null default '',
  status text not null default 'Captured' check (status in (
    'Captured', 'Researching', 'Evaluating', 'Shortlisted',
    'Validating', 'Planning', 'In execution', 'Launched', 'Rejected', 'Archived'
  )),
  related_venture_id uuid references public.ventures(id) on delete set null,
  converted_project_id uuid references public.projects(id) on delete set null,
  next_actions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.idea_evaluations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  idea_id uuid not null references public.ideas(id) on delete cascade,
  scores jsonb not null default '{}'::jsonb,
  weights jsonb not null default '{}'::jsonb,
  weighted_total numeric(5,2) not null default 0,
  rationale text not null default '',
  is_ai_estimate boolean not null default false,
  evaluated_at timestamptz not null default now()
);

create table if not exists public.idea_research (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  idea_id uuid not null references public.ideas(id) on delete cascade,
  title text not null,
  source_url text not null default '',
  findings text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.idea_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  idea_id uuid not null references public.ideas(id) on delete cascade,
  title text not null,
  completed boolean not null default false
);

-- ============================================================================
-- INTEGRATIONS & AUTOMATIONS
-- ============================================================================

create table if not exists public.integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider_key text not null,
  name text not null,
  description text not null default '',
  connection_status text not null default 'not_configured' check (connection_status in ('connected', 'awaiting_credentials', 'error', 'disconnected', 'not_configured')),
  required_permissions jsonb not null default '[]'::jsonb,
  configuration jsonb not null default '{}'::jsonb,
  last_sync_at timestamptz,
  health_status text not null default 'unknown',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, provider_key)
);

-- Restricted credentials metadata table (never stores plaintext server env secrets in client queries)
create table if not exists public.integration_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  integration_id uuid not null references public.integrations(id) on delete cascade,
  credential_label text not null default '',
  env_var_hint text not null default '',
  configured_on_server boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_workflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  trigger_event text not null,
  conditions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  n8n_workflow_id text not null default '',
  n8n_webhook_url text not null default '',
  enabled boolean not null default true,
  max_runs_per_hour integer not null default 30,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workflow_id uuid references public.automation_workflows(id) on delete set null,
  trigger_event text not null,
  idempotency_key text not null default '',
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed', 'skipped_duplicate')),
  payload jsonb not null default '{}'::jsonb,
  error_message text not null default '',
  executed_at timestamptz not null default now()
);

create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  source text not null default 'n8n',
  workflow_id text not null default '',
  event_type text not null default '',
  payload jsonb not null default '{}'::jsonb,
  verified boolean not null default false,
  received_at timestamptz not null default now()
);

create table if not exists public.synchronization_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  operation_id text not null,
  entity_type text not null,
  entity_id text not null,
  status text not null check (status in ('pending', 'synced', 'conflict', 'failed')),
  attempts integer not null default 0,
  error_message text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, operation_id)
);

-- ============================================================================
-- ENABLE RLS & OWNER-ISOLATED POLICIES ACROSS ALL V2 TABLES
-- ============================================================================

do $$
declare
  tbl text;
  tables text[] := array[
    'user_preferences','user_sessions','notifications','audit_logs',
    'ai_providers','ai_models','ai_conversations','ai_messages','ai_memory',
    'ai_agents','ai_agent_executions','ai_tool_registry','ai_tool_executions',
    'ai_usage_records','daily_briefings',
    'projects','project_members','project_milestones','tasks','task_subtasks',
    'goals','reminders','calendar_events','focus_sessions',
    'capture_items','notes','documents','document_chunks',
    'knowledge_entities','knowledge_relationships','tags','record_tags',
    'ventures','venture_members','venture_goals','venture_metrics',
    'venture_milestones','venture_documents',
    'organizations','contacts','pipeline_stages','leads','opportunities',
    'client_activities','communications','proposals','meetings',
    'financial_accounts','transaction_categories','transactions','budgets',
    'financial_goals','recurring_transactions',
    'academic_courses','academic_subjects','academic_topics','study_sessions',
    'study_resources','flashcards','quizzes','quiz_attempts','learning_progress',
    'exercises','workout_programs','workouts','workout_sets','body_measurements',
    'nutrition_entries','habit_definitions','habit_logs','sleep_logs',
    'ideas','idea_evaluations','idea_research','idea_milestones',
    'integrations','integration_credentials','automation_workflows',
    'automation_executions','webhook_events','synchronization_jobs'
  ];
begin
  foreach tbl in array tables loop
    execute format('alter table public.%I enable row level security;', tbl);

    execute format('drop policy if exists "%s_select_own" on public.%I;', tbl, tbl);
    execute format('create policy "%s_select_own" on public.%I for select to authenticated using (auth.uid() = user_id);', tbl, tbl);

    execute format('drop policy if exists "%s_insert_own" on public.%I;', tbl, tbl);
    execute format('create policy "%s_insert_own" on public.%I for insert to authenticated with check (auth.uid() = user_id);', tbl, tbl);

    execute format('drop policy if exists "%s_update_own" on public.%I;', tbl, tbl);
    execute format('create policy "%s_update_own" on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);', tbl, tbl);

    execute format('drop policy if exists "%s_delete_own" on public.%I;', tbl, tbl);
    execute format('create policy "%s_delete_own" on public.%I for delete to authenticated using (auth.uid() = user_id);', tbl, tbl);
  end loop;
end $$;
