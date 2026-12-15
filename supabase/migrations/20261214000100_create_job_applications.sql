create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  company text not null,
  role text not null,
  status text not null default 'saved'
    check (status in ('saved', 'applied', 'interviewing', 'offer', 'rejected', 'withdrawn')),
  job_url text,
  location text,
  applied_at date,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.job_applications enable row level security;

revoke all on table public.job_applications from anon;
grant select, insert, update, delete
  on table public.job_applications to authenticated;

create index if not exists job_applications_user_id_idx
  on public.job_applications (user_id);

drop policy if exists job_applications_select_own on public.job_applications;
create policy job_applications_select_own
  on public.job_applications for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists job_applications_insert_own on public.job_applications;
create policy job_applications_insert_own
  on public.job_applications for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists job_applications_update_own on public.job_applications;
create policy job_applications_update_own
  on public.job_applications for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists job_applications_delete_own on public.job_applications;
create policy job_applications_delete_own
  on public.job_applications for delete to authenticated
  using ((select auth.uid()) = user_id);
