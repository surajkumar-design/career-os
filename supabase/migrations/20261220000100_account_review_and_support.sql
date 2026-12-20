-- Keep account restrictions enforceable for existing Supabase sessions.
alter table public.support_requests add column if not exists contact_email text;

create table if not exists public.account_restrictions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null check (state in ('locked', 'banned')),
  reason text not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.account_action_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('lock', 'unlock', 'ban', 'unban')),
  reason text not null,
  evidence_note text not null default '',
  evidence_type text,
  evidence_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  feature text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Preserve restrictions created by the older Ban control.
insert into public.account_restrictions (user_id, state, reason)
select id, 'banned', 'Ban applied before reasoned account reviews were available.'
from auth.users where banned_until > now()
on conflict (user_id) do nothing;

create index if not exists account_action_history_user_created_idx
  on public.account_action_history (user_id, created_at desc);
create index if not exists security_events_user_created_idx
  on public.security_events (user_id, created_at desc);
create index if not exists support_requests_contact_email_idx
  on public.support_requests (lower(contact_email));

alter table public.account_restrictions enable row level security;
alter table public.account_action_history enable row level security;
alter table public.security_events enable row level security;

revoke all on public.account_restrictions, public.account_action_history,
  public.security_events from anon, authenticated;
grant all on public.account_restrictions, public.account_action_history,
  public.security_events to service_role;

create or replace function public.my_account_state()
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select state from public.account_restrictions
    where user_id = (select auth.uid())
  ), 'active');
$$;
revoke all on function public.my_account_state() from public, anon;
grant execute on function public.my_account_state() to authenticated;

create or replace function public.account_access_allowed()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and not exists (
    select 1 from public.account_restrictions
    where user_id = (select auth.uid())
  );
$$;
revoke all on function public.account_access_allowed() from public, anon;
grant execute on function public.account_access_allowed() to authenticated;

drop policy if exists job_applications_select_own on public.job_applications;
create policy job_applications_select_own on public.job_applications
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.account_access_allowed()));

drop policy if exists job_applications_insert_own on public.job_applications;
create policy job_applications_insert_own on public.job_applications
  for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.account_access_allowed()));

drop policy if exists job_applications_update_own on public.job_applications;
create policy job_applications_update_own on public.job_applications
  for update to authenticated
  using ((select auth.uid()) = user_id and (select public.account_access_allowed()))
  with check ((select auth.uid()) = user_id and (select public.account_access_allowed()));

drop policy if exists job_applications_delete_own on public.job_applications;
create policy job_applications_delete_own on public.job_applications
  for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.account_access_allowed()));
