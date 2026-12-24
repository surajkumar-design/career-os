create table public.notification_reads (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  alert_key text not null check (length(alert_key) between 1 and 160),
  primary key (user_id, alert_key)
);
alter table public.notification_reads enable row level security;
revoke all on public.notification_reads from anon, authenticated, public;
grant select, insert on public.notification_reads to authenticated;
create policy "Read own notification receipts" on public.notification_reads
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Record own notification receipts" on public.notification_reads
  for insert to authenticated with check (user_id = (select auth.uid()));
