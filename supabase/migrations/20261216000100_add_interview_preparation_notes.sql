alter table public.job_applications
  add column if not exists preparation_notes text not null default '';
