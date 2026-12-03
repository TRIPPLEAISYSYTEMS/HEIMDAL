-- Heimdal Supabase PostgreSQL Schema & Row-Level Security Policies
-- Run this script once in your Supabase project's SQL Editor.

create extension if not exists pgcrypto;

-- 1. User Profiles Table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  display_name text not null default 'Operator' check (char_length(display_name) <= 120),
  avatar_url text not null default '' check (
    char_length(avatar_url) <= 512
    and (avatar_url = '' or avatar_url ~ '^https://')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Workspaces Table (one primary workspace per user)
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  schema_version integer not null default 2 check (schema_version = 2),
  payload jsonb not null check (octet_length(payload::text) <= 950000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workspaces_user_id_idx on public.workspaces(user_id);

-- 3. Server-Authoritative updated_at Trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_workspaces_updated_at on public.workspaces;
create trigger trg_workspaces_updated_at
before update on public.workspaces
for each row execute function public.set_updated_at();

-- 4. Enable Row Level Security (Default Deny)
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;

-- 5. Profiles RLS Policies (Owner-Isolated)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles
for insert
to authenticated
with check (
  auth.uid() = id
  and lower(email) = lower(coalesce(auth.jwt()->>'email', email))
);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (
  auth.uid() = id
  and lower(email) = lower(coalesce(auth.jwt()->>'email', email))
);

-- 6. Workspaces RLS Policies (Owner-Isolated, Master Gate on profile existence)
drop policy if exists "workspaces_select_own" on public.workspaces;
create policy "workspaces_select_own"
on public.workspaces
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "workspaces_insert_own" on public.workspaces;
create policy "workspaces_insert_own"
on public.workspaces
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.profiles p where p.id = auth.uid()
  )
);

drop policy if exists "workspaces_update_own" on public.workspaces;
create policy "workspaces_update_own"
on public.workspaces
for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.profiles p where p.id = auth.uid()
  )
);

-- 7. Enable Realtime sync for workspaces table
do $$
begin
  alter publication supabase_realtime add table public.workspaces;
exception
  when duplicate_object then null;
end $$;
