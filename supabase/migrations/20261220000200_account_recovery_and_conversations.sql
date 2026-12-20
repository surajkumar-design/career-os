alter table public.support_requests
  add column if not exists access_token_hash text,
  add column if not exists verified_user_id uuid references auth.users(id) on delete set null;

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.support_requests(id) on delete cascade,
  sender text not null check (sender in ('user', 'admin')),
  message text not null check (length(message) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_request_created_idx
  on public.support_messages (request_id, created_at);

create table if not exists public.account_recovery_challenges (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '20 minutes'),
  used_at timestamptz
);
create index if not exists account_recovery_challenges_email_idx
  on public.account_recovery_challenges (lower(email), created_at desc);

alter table public.account_action_history drop constraint if exists account_action_history_action_check;
alter table public.account_action_history add constraint account_action_history_action_check
  check (action in ('lock', 'unlock', 'ban', 'unban', 'warn', 'self_lock', 'self_unlock'));

alter table public.support_messages enable row level security;
alter table public.account_recovery_challenges enable row level security;
revoke all on public.support_messages, public.account_recovery_challenges from anon, authenticated;
grant all on public.support_messages, public.account_recovery_challenges to service_role;

create or replace function public.admin_search_users(search_term text)
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
  banned_until timestamptz, email_confirmed_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select u.id, u.email::text, u.created_at, u.last_sign_in_at, u.banned_until, u.email_confirmed_at
  from auth.users u
  where u.email ilike '%' || search_term || '%' or u.id::text = search_term
  order by u.created_at desc
  limit 100;
$$;
revoke all on function public.admin_search_users(text) from public, anon, authenticated;
grant execute on function public.admin_search_users(text) to service_role;
