-- HEIMDAL Multi-Model AI Upgrade Migration (Non-destructive extension of V2 AI tables)
-- Extends existing ai_providers, ai_models, ai_conversations, ai_messages, and ai_usage_records.
-- Does NOT create duplicate AI tables or alter existing RLS ownership semantics.

alter table if exists public.ai_providers
  add column if not exists last_latency_ms integer,
  add column if not exists last_error text not null default '',
  add column if not exists cooldown_until timestamptz;

alter table if exists public.ai_models
  add column if not exists free_tier_status text not null default 'unknown'
    check (free_tier_status in ('verified_free', 'free_limited', 'paid', 'unknown')),
  add column if not exists supports_vision boolean not null default false,
  add column if not exists context_window integer,
  add column if not exists discovery_source text not null default 'registry',
  add column if not exists source_url text not null default '',
  add column if not exists last_verified_at timestamptz,
  add column if not exists is_available boolean not null default true;

alter table if exists public.ai_conversations
  add column if not exists routing_mode text not null default 'manual'
    check (routing_mode in ('manual', 'auto_free', 'auto_best')),
  add column if not exists task_profile text not null default 'general';

alter table if exists public.ai_messages
  add column if not exists provider_key text not null default '',
  add column if not exists model_id text not null default '',
  add column if not exists fallback_from text,
  add column if not exists routing_reason text;

alter table if exists public.ai_usage_records
  add column if not exists error_code text,
  add column if not exists routing_mode text not null default 'manual',
  add column if not exists quota_source text not null default 'locally_estimated'
    check (quota_source in ('provider_reported', 'locally_estimated', 'unknown')),
  add column if not exists fallback_used boolean not null default false;
