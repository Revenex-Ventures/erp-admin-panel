-- Atomic account-access transitions and bounded account-administration requests.
-- Edge handler supplies an Auth-validated actor and assurance; clients cannot
-- call these service-only RPCs. Existing profile/RLS deactivation semantics stay.
-- Rollback: stop admin-accounts; retain quota/audit history for investigation.
begin;

create table public.account_request_limits (
 school_id text not null references public.schools(id) on delete cascade,
 actor_id uuid not null references public.profiles(id) on delete cascade,
 window_start timestamptz not null,
 requests integer not null check (requests between 1 and 100),
 primary key(school_id,actor_id,window_start)
);
alter table public.account_request_limits enable row level security;
revoke all on public.account_request_limits from public,anon,authenticated;

create function public.reserve_account_request(p_actor_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.profiles; w timestamptz:=date_trunc('hour',now()); used integer;
begin
 select * into a from public.profiles where id=p_actor_id and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended('account-quota:'||a.school_id,0));
 delete from public.account_request_limits where school_id=a.school_id and window_start<w-interval '1 day';
 select coalesce(sum(requests),0) into used from public.account_request_limits where school_id=a.school_id and window_start=w;
 if used>=500 or exists(select 1 from public.account_request_limits where school_id=a.school_id and actor_id=a.id and window_start=w and requests>=100) then return false; end if;
 insert into public.account_request_limits(school_id,actor_id,window_start,requests) values(a.school_id,a.id,w,1)
 on conflict(school_id,actor_id,window_start) do update set requests=public.account_request_limits.requests+1;
 return true;
end $$;
revoke all on function public.reserve_account_request(uuid) from public,anon,authenticated;
grant execute on function public.reserve_account_request(uuid) to service_role;

create function public.set_account_access(p_actor_id uuid,p_user_id uuid,p_active boolean,p_aal text) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.profiles; t public.profiles;
begin
 if p_active is null or p_aal is distinct from 'aal2' or p_actor_id=p_user_id then
  raise exception 'Account change denied' using errcode='42501'; end if;
 select * into a from public.profiles where id=p_actor_id;
 if not found then raise exception 'Account change denied' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('account-access:'||a.school_id,0));
 -- Recheck after the lock: another administrator might have deactivated the
 -- caller while this request waited. No stale profile snapshot is trusted.
 select * into a from public.profiles where id=p_actor_id and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found then raise exception 'Account change denied' using errcode='42501'; end if;
 select * into t from public.profiles where id=p_user_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Account not found' using errcode='42501'; end if;
 if not p_active and t.role in ('ADMIN','PRINCIPAL') and not exists(
  select 1 from public.profiles where school_id=t.school_id and id<>t.id and deactivated_at is null and role in ('ADMIN','PRINCIPAL')) then
  raise exception 'Cannot deactivate the last active administrator' using errcode='23514'; end if;
 if (t.deactivated_at is null)=p_active then return false; end if;
 update public.profiles set deactivated_at=case when p_active then null else now() end where id=t.id;
 if not p_active then
  update public.push_devices set revoked_at=now(),updated_at=now() where user_id=t.id and revoked_at is null;
 end if;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(a.school_id,a.session_id,a.id,case when p_active then 'reactivate_account' else 'deactivate_account' end,'accounts',t.id::text);
 return true;
end $$;
revoke all on function public.set_account_access(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.set_account_access(uuid,uuid,boolean,text) to service_role;
commit;
