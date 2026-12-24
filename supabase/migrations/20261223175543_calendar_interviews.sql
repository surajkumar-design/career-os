-- The composite key prevents linking another user's application.
create unique index job_applications_owner_id on public.job_applications(user_id,id);
create table public.application_history (
  id bigint generated always as identity primary key,
  user_id uuid not null, application_id uuid not null,
  previous_status text, status text not null, changed_at timestamptz not null default now(),
  foreign key (user_id,application_id) references public.job_applications(user_id,id) on delete cascade
);
create index application_history_by_job on public.application_history(user_id,application_id,changed_at desc);
alter table public.application_history enable row level security;
revoke all on public.application_history from public,anon,authenticated;
grant select on public.application_history to authenticated;
create policy read_history on public.application_history for select to authenticated
  using (user_id=(select auth.uid()) and (select public.account_access_allowed()));
create function career_private.track_job_status() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or old.status is distinct from new.status then
    insert into public.application_history(user_id,application_id,previous_status,status)
      values(new.user_id,new.id,old.status,new.status);
  end if;
  return new;
end $$;
revoke all on function career_private.track_job_status() from public,anon,authenticated;
create trigger record_job_status after insert or update of status on public.job_applications
  for each row execute function career_private.track_job_status();

create table public.scheduled_interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(), application_id uuid not null,
  foreign key (user_id,application_id) references public.job_applications(user_id,id) on delete cascade,
  round text not null check(length(trim(round)) between 1 and 180),
  starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
  mode text not null default 'Online' check(mode in ('Online','Phone','In person')),
  meeting_url text check(length(meeting_url)<=2048 and meeting_url ~* '^https://'),
  location text check(length(location)<=500), interviewer text check(length(interviewer)<=200),
  notes text check(length(notes)<=6000), feedback text check(length(feedback)<=6000),
  result text check(result in ('Pending','Passed','Not selected')),
  status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')),
  google_event text check(google_event ~ '^[A-Za-z0-9_-]{1,1024}$'),
  google_revision text check(length(google_revision)<512),
  reminder_day boolean not null default true, reminder_half_hour boolean not null default true,
  email_alerts boolean not null default false,
  mark_interviewing boolean not null default true,
  unique(user_id,google_event)
);
create index interviews_by_job on public.scheduled_interviews(user_id,application_id);
create index interviews_by_start on public.scheduled_interviews(starts_at) where status='scheduled';
create function career_private.mark_interviewing() returns trigger language plpgsql set search_path='' as $$
begin
  if new.mark_interviewing and new.status='scheduled' then
    update public.job_applications set status='interviewing'
      where id=new.application_id and user_id=new.user_id and status in ('saved','applied');
  end if;
  return new;
end $$;
create trigger interview_added after insert on public.scheduled_interviews
  for each row execute function career_private.mark_interviewing();

create table public.ignored_invitations (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  google_event text not null check(length(google_event) between 1 and 1024),
  primary key(user_id,google_event)
);
create table public.follow_up_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check(length(trim(title)) between 1 and 160),
  date date not null, done boolean not null default false
);
create index follow_ups_owner on public.follow_up_reminders(user_id,date);
create table public.interview_recaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  company text not null, role text not null, summary text not null check(length(summary)<=20000),
  time timestamptz not null default now()
);
create index recaps_owner on public.interview_recaps(user_id,time desc);
do $$
declare t text;
begin
  foreach t in array array['scheduled_interviews','ignored_invitations','follow_up_reminders','interview_recaps'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('create policy own_rows on public.%I for all to authenticated
      using(user_id=(select auth.uid()) and (select public.account_access_allowed()))
      with check(user_id=(select auth.uid()) and (select public.account_access_allowed()))',t);
  end loop;
end $$;
grant select,update on public.scheduled_interviews to service_role;
grant select on public.ignored_invitations to service_role;

create table public.calendar_links (
  user_id uuid primary key references auth.users on delete cascade,
  vault_id uuid unique not null,
  synced_at timestamptz, reconnect boolean not null default false
);
alter table public.calendar_links enable row level security;
revoke all on public.calendar_links from public,anon,authenticated;
grant select,update,delete on public.calendar_links to service_role;
create function public.save_calendar_link(account uuid, credential text)
returns void language plpgsql security definer set search_path='' as $$
declare ref uuid;
begin
  select vault_id into ref from public.calendar_links where user_id=account for update;
  if ref is null then
    insert into public.calendar_links(user_id,vault_id) values(account,vault.create_secret(credential));
  else
    perform vault.update_secret(ref,credential);
    update public.calendar_links set reconnect=false,synced_at=null where user_id=account;
  end if;
end $$;
create function public.calendar_credential(account uuid)
returns text language sql security definer set search_path='' as $$
  select v.decrypted_secret from vault.decrypted_secrets v
    join public.calendar_links l on l.vault_id=v.id where l.user_id=account
$$;
create function career_private.remove_calendar_secret() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from vault.secrets where id=old.vault_id;
  return old;
end $$;
create trigger drop_calendar_secret after delete on public.calendar_links
  for each row execute function career_private.remove_calendar_secret();

create table career_private.sent_interview_alerts (
  interview_id uuid references public.scheduled_interviews on delete cascade,
  starts_at timestamptz, minutes integer, primary key(interview_id,starts_at,minutes)
);
create function public.claim_interview_alerts()
returns table(recipient text, minutes_left int)
language sql security definer set search_path='' as $$
  with due as (
    select i.id,i.starts_at,
      case when i.starts_at<=now()+interval '30 minutes' then 30 else 1440 end as mins
    from public.scheduled_interviews i
    where i.email_alerts and i.status='scheduled' and i.starts_at>now() and
      ((i.reminder_day and i.starts_at between now()+interval '23 hours 55 minutes' and now()+interval '24 hours')
      or (i.reminder_half_hour and i.starts_at between now()+interval '25 minutes' and now()+interval '30 minutes'))
      and not exists(select 1 from public.account_restrictions a where a.user_id=i.user_id)
  ), claimed as (
    insert into career_private.sent_interview_alerts select * from due on conflict do nothing
    returning interview_id,minutes
  )
  select u.email::text,c.minutes from claimed c join public.scheduled_interviews i on i.id=c.interview_id
    join auth.users u on i.user_id=u.id where u.email_confirmed_at is not null;
$$;
revoke all on function public.save_calendar_link(uuid,text),public.calendar_credential(uuid),public.claim_interview_alerts() from public,anon,authenticated;
grant execute on function public.save_calendar_link(uuid,text),public.calendar_credential(uuid),public.claim_interview_alerts() to service_role;
revoke all on function career_private.remove_calendar_secret(),career_private.mark_interviewing() from public,anon,authenticated;
