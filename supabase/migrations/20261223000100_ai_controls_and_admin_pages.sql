begin;
insert into public.service_settings(setting_key,value,description) values
('ai_controls','{"starts":5,"requests":30,"input_rate":0,"output_rate":0,"budget":0}',
 'Daily UTC interview limits and estimated USD rates per million tokens')
on conflict do nothing;

alter table public.ai_usage_events
  add column starts_interview boolean not null default false,
  add column estimated_usd numeric,
  add column reserved_usd numeric,
  add column input_rate numeric,
  add column output_rate numeric,
  drop constraint ai_usage_events_status_check,
  add constraint ai_usage_events_status_check check(status in ('pending','success','error'));

-- A single settings row serializes admission across workers. No lock spans an AI call.
create function public.reserve_interview(account uuid, model_name text, is_start boolean,
                                         input_bound int, output_bound int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cfg jsonb;
  daily_calls bigint;
  daily_starts bigint;
  spent numeric;
  hold numeric;
  ir numeric;
  outr numeric;
  event_id uuid;
  today timestamptz := date_trunc('day', now(), 'UTC');
begin
  select value into strict cfg from public.service_settings where setting_key='ai_controls' for update;
  select count(*) filter(where user_id=account),
         count(*) filter(where user_id=account and starts_interview),
         coalesce(sum(coalesce(estimated_usd,reserved_usd)),0)
    into daily_calls,daily_starts,spent
    from public.ai_usage_events where created_at>=today and feature='mock_interviews';
  if daily_calls >= (cfg->>'requests')::int then
    return '{"limit":"requests"}';
  end if;
  if is_start and daily_starts >= (cfg->>'starts')::int then
    return '{"limit":"starts"}';
  end if;
  ir := (cfg->>'input_rate')::numeric;
  outr := (cfg->>'output_rate')::numeric;
  if ir>0 and outr>0 then
    hold := (input_bound*ir + output_bound*outr)/1000000;
  end if;
  if (cfg->>'budget')::numeric>0 and (hold is null or spent+hold>(cfg->>'budget')::numeric) then
    return '{"limit":"budget"}';
  end if;
  insert into public.ai_usage_events(user_id,model,feature,status,starts_interview,reserved_usd,input_rate,output_rate)
    values(account,model_name,'mock_interviews','pending',is_start,hold,ir,outr)
    returning id into event_id;
  return jsonb_build_object('id',event_id);
end $$;
revoke all on function public.reserve_interview from public,anon,authenticated;
grant execute on function public.reserve_interview to service_role;

create function public.settle_interview() returns trigger language plpgsql set search_path='' as $$
begin
  if new.reserved_usd is not null and new.input_tokens>0 and new.output_tokens>0 then
    new.estimated_usd := (new.input_tokens*new.input_rate + new.output_tokens*new.output_rate)/1000000;
    new.reserved_usd := null;
  end if;
  return new;
end $$;
create trigger settle_interview before update of status on public.ai_usage_events
  for each row execute function public.settle_interview();

-- Service-only views expose email addresses to authenticated admin endpoints.
create view public.admin_usage_rows as
  select e.*,u.email as user_email from public.ai_usage_events e left join auth.users u on u.id=e.user_id;
create view public.admin_audit_rows as
  select a.id,a.action,a.target_type,a.details,a.created_at,u.email as actor_email,
    case when a.target_type='user' then t.email::text else a.target_id end as target_label
  from public.admin_audit_logs a left join auth.users u on u.id=a.actor_user_id
  left join auth.users t on a.target_type='user' and t.id::text=a.target_id;
create view public.admin_daily_usage as
  select e.user_id,u.email as user_email, count(*) as requests,
    count(*) filter(where starts_interview) as starts,
    sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,
    sum(estimated_usd) as estimated_usd, sum(reserved_usd) as reserved_usd,
    count(*) filter(where estimated_usd is null and reserved_usd is null) as unpriced
  from public.ai_usage_events e left join auth.users u on u.id=e.user_id
  where e.created_at>=date_trunc('day',now(),'UTC') and feature='mock_interviews'
  group by e.user_id,u.email;
create view public.admin_daily_totals as
  select sum(requests) as requests,sum(estimated_usd) as estimated_usd,
    sum(reserved_usd) as reserved_usd,sum(unpriced) as unpriced from public.admin_daily_usage;
revoke all on public.admin_usage_rows,public.admin_audit_rows,public.admin_daily_usage,public.admin_daily_totals
  from public,anon,authenticated;
grant select on public.admin_usage_rows,public.admin_audit_rows,public.admin_daily_usage,public.admin_daily_totals to service_role;

create or replace function public.admin_search_users(search_term text)
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
  banned_until timestamptz, email_confirmed_at timestamptz)
language sql stable security definer set search_path='' as $$
  select u.id,u.email::text,u.created_at,u.last_sign_in_at,u.banned_until,u.email_confirmed_at
  from auth.users u where search_term='' or u.email ilike '%' || search_term || '%'
  order by u.created_at desc,u.id;
$$;
revoke all on function public.admin_search_users(text) from public,anon,authenticated;
grant execute on function public.admin_search_users(text) to service_role;
commit;
