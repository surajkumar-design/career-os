alter table public.job_applications
  add column if not exists job_description text,
  add column if not exists resume_text text,
  add column if not exists match_report jsonb,
  add column if not exists match_analyzed_at timestamptz;
