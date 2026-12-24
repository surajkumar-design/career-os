create table public.application_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  application_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 160),
  notes text check (length(notes) <= 3000),
  occurred_at timestamptz not null,
  foreign key (user_id, application_id) references public.job_applications(user_id, id) on delete cascade
);
create index application_activities_by_job on public.application_activities(user_id, application_id, occurred_at desc);
alter table public.application_activities enable row level security;
revoke all on public.application_activities from public, anon, authenticated;
grant select, insert, delete on public.application_activities to authenticated;
create policy manage_own_activities on public.application_activities for all to authenticated
  using (user_id = (select auth.uid()) and (select public.account_access_allowed()))
  with check (user_id = (select auth.uid()) and (select public.account_access_allowed()));
