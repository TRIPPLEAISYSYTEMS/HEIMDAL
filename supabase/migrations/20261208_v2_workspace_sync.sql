-- HEIMDAL V2 Full Workspace Snapshot Sync Migration (Idempotent & Non-Destructive)
-- Ensures all V2 client state (lift progress, lap timers, hydration, achievement points,
-- online courses, notes, captures, CRM, finance, opportunities, goals, AI memory/threads, etc.)
-- persists reliably in Supabase across deployments, devices, and origin changes.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.heimdal_v2_snapshots (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  schema_version integer not null default 2 check (schema_version = 2),
  client_updated_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb check (octet_length(payload::text) <= 4194304),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_heimdal_v2_snapshots_updated_at on public.heimdal_v2_snapshots;
create trigger trg_heimdal_v2_snapshots_updated_at
before update on public.heimdal_v2_snapshots
for each row execute function public.set_updated_at();

alter table public.heimdal_v2_snapshots enable row level security;

drop policy if exists "heimdal_v2_snapshots_select_own" on public.heimdal_v2_snapshots;
create policy "heimdal_v2_snapshots_select_own"
on public.heimdal_v2_snapshots
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "heimdal_v2_snapshots_insert_own" on public.heimdal_v2_snapshots;
create policy "heimdal_v2_snapshots_insert_own"
on public.heimdal_v2_snapshots
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.profiles p where p.id = auth.uid()
  )
);

drop policy if exists "heimdal_v2_snapshots_update_own" on public.heimdal_v2_snapshots;
create policy "heimdal_v2_snapshots_update_own"
on public.heimdal_v2_snapshots
for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.profiles p where p.id = auth.uid()
  )
);

drop policy if exists "heimdal_v2_snapshots_delete_own" on public.heimdal_v2_snapshots;
create policy "heimdal_v2_snapshots_delete_own"
on public.heimdal_v2_snapshots
for delete
to authenticated
using (auth.uid() = user_id);

-- Safely widen workspaces payload limit (from 950 KB to 4 MB) so V2 fallback embeds never hit size rejections
do $$
begin
  alter table if exists public.workspaces drop constraint if exists workspaces_payload_check;
  alter table if exists public.workspaces
    add constraint workspaces_payload_check check (octet_length(payload::text) <= 4194304);
exception
  when undefined_table then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.heimdal_v2_snapshots;
exception
  when duplicate_object then null;
end $$;
