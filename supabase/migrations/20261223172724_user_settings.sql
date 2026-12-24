create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  headline text check (char_length(headline) <= 150),
  location text check (char_length(location) <= 100),
  phone text check (char_length(phone) <= 32),
  linkedin text check (char_length(linkedin) <= 500),
  github text check (char_length(github) <= 500),
  portfolio text check (char_length(portfolio) <= 500),
  theme text not null default 'light' check (theme in ('light','dark','system')),
  collapsed boolean not null default false,
  page_size integer not null default 10 check (page_size in (10,15,25,50,100)),
  reminder_alerts boolean not null default true,
  support_email boolean not null default true,
  usage_alerts boolean not null default true,
  interview_focus text not null default 'behavioral' check (interview_focus in ('behavioral','role_specific'))
);
alter table public.user_settings enable row level security;
revoke all on public.user_settings from public, anon, authenticated;
grant select, insert, update on public.user_settings to authenticated;
create policy own_settings on public.user_settings for all to authenticated
  using (user_id = (select auth.uid()) and (select public.account_access_allowed()))
  with check (user_id = (select auth.uid()) and (select public.account_access_allowed()));

create schema if not exists career_private;
revoke all on schema career_private from public, anon;
grant usage on schema career_private to authenticated;

create function career_private.daily_allowance()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'starts', coalesce(d.starts,0), 'requests', coalesce(d.requests,0),
    'start_limit', (s.value->>'starts')::int, 'request_limit', (s.value->>'requests')::int,
    'reset_at', date_trunc('day',now(),'UTC') + interval '24 hours'
  )
  from public.service_settings s
  left join public.admin_daily_usage d on d.user_id=(select auth.uid())
  where s.setting_key='ai_controls' and (select public.account_access_allowed());
$$;
revoke all on function career_private.daily_allowance() from public, anon;
grant execute on function career_private.daily_allowance() to authenticated;

create function public.my_ai_allowance()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select career_private.daily_allowance();
$$;
revoke all on function public.my_ai_allowance() from public, anon;
grant execute on function public.my_ai_allowance() to authenticated;

-- Support intake accepts guest tickets. Only a verified matching address can opt out.
create function public.support_email_enabled(address text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from auth.users u join public.user_settings s on s.user_id=u.id
    where lower(u.email)=lower(address) and u.email_confirmed_at is not null and not s.support_email
  );
$$;
revoke all on function public.support_email_enabled(text) from public, anon, authenticated;
grant execute on function public.support_email_enabled(text) to service_role;
