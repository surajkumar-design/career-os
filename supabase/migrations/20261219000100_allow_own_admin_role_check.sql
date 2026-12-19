-- Let a signed-in account check only its own admin membership for route separation.
-- Administrative data and all write access remain service-role-only.
grant select on public.admin_users to authenticated;

drop policy if exists "Users can check own admin membership" on public.admin_users;
create policy "Users can check own admin membership"
  on public.admin_users
  for select
  to authenticated
  using (auth.uid() = user_id);
