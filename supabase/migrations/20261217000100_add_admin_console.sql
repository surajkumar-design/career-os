create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null default 'general',
  subject text not null,
  message text not null,
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'closed')),
  admin_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.feature_flags (
  flag_key text primary key,
  enabled boolean not null default true,
  description text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.service_settings (
  setting_key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  feature text not null,
  model text not null,
  status text not null check (status in ('success', 'error')),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  duration_ms integer not null default 0 check (duration_ms >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists support_requests_status_created_idx
  on public.support_requests (status, created_at desc);
create index if not exists ai_usage_events_created_idx
  on public.ai_usage_events (created_at desc);
create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);

insert into public.feature_flags (flag_key, enabled, description)
values
  ('resume_match', true, 'Allow resume-to-job-description matching.'),
  ('resume_uploads', true, 'Allow resume document uploads and extraction.'),
  ('resume_readability', true, 'Allow resume readability analysis.'),
  ('mock_interviews', true, 'Allow AI-generated mock interview practice.')
on conflict (flag_key) do nothing;

insert into public.service_settings (setting_key, value, description)
values
  ('maintenance_mode', 'false'::jsonb, 'Temporarily pause Career OS API features.'),
  ('interview_requests_per_10_minutes', '12'::jsonb, 'Per-user AI interview request limit.')
on conflict (setting_key) do nothing;

alter table public.admin_users enable row level security;
alter table public.support_requests enable row level security;
alter table public.feature_flags enable row level security;
alter table public.service_settings enable row level security;
alter table public.ai_usage_events enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on public.admin_users, public.support_requests, public.feature_flags,
  public.service_settings, public.ai_usage_events, public.admin_audit_logs
  from anon, authenticated;
grant all on public.admin_users, public.support_requests, public.feature_flags,
  public.service_settings, public.ai_usage_events, public.admin_audit_logs
  to service_role;

create or replace function public.admin_overview_counts()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'applications', (select count(*) from public.job_applications),
    'open_support_requests', (
      select count(*) from public.support_requests where status in ('open', 'in_progress')
    ),
    'ai_requests_30_days', (
      select count(*) from public.ai_usage_events
      where created_at >= now() - interval '30 days'
    ),
    'ai_errors_30_days', (
      select count(*) from public.ai_usage_events
      where status = 'error' and created_at >= now() - interval '30 days'
    )
  );
$$;

revoke all on function public.admin_overview_counts() from public, anon, authenticated;
grant execute on function public.admin_overview_counts() to service_role;
