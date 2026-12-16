-- Privacy Consent Columns, Profile Delete Policy, and Self-Serve Account Data Deletion RPC
-- Run this migration in Supabase SQL Editor after 20261206_heimdal_v2.sql and 20261208_v2_workspace_sync.sql.

-- 1. Allow authenticated users to delete their own profile row
drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
on public.profiles
for delete
to authenticated
using (auth.uid() = id);

-- 2. Add explicit opt-in communication & age consent timestamps (default false / null)
do $$
begin
  if to_regclass('public.user_preferences') is not null then
    alter table public.user_preferences
      add column if not exists marketing_opt_in boolean not null default false,
      add column if not exists product_updates_opt_in boolean not null default false,
      add column if not exists consent_updated_at timestamptz,
      add column if not exists age_confirmed_at timestamptz,
      add column if not exists unsubscribed_at timestamptz;
  end if;
end $$;

-- 3. Self-serve database cleanup RPC for authenticated user deletion
create or replace function public.delete_my_account_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if to_regclass('public.heimdal_v2_snapshots') is not null then
    delete from public.heimdal_v2_snapshots where user_id = v_uid;
  end if;

  if to_regclass('public.workspaces') is not null then
    delete from public.workspaces where user_id = v_uid;
  end if;

  if to_regclass('public.agent_conversations') is not null then
    delete from public.agent_conversations where user_id = v_uid;
  end if;

  if to_regclass('public.user_preferences') is not null then
    delete from public.user_preferences where user_id = v_uid;
  end if;

  if to_regclass('public.profiles') is not null then
    delete from public.profiles where id = v_uid;
  end if;

  return jsonb_build_object(
    'ok', true,
    'deleted_user_id', v_uid,
    'deleted_at', now()
  );
end;
$$;

revoke all on function public.delete_my_account_data() from public;
grant execute on function public.delete_my_account_data() to authenticated;
