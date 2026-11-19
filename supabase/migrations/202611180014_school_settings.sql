begin;
-- Settings module: school profile details + academic-session dates.
-- Panel-managed records only; no live settings are changed by shipping this file.

-- School-level membership helper (context_ok needs a session; the school
-- profile is school-scoped, not session-scoped). Security definer so the
-- profiles lookup cannot recurse into the profiles RLS policy.
create or replace function erp_private.school_member(s text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=s)
$$;
revoke all on function erp_private.school_member(text) from public, anon;
grant execute on function erp_private.school_member(text) to authenticated;

create table public.school_profile (
 school_id text primary key references public.schools,
 payload jsonb not null default '{}'::jsonb);
alter table public.school_profile enable row level security;
revoke all on public.school_profile from anon, authenticated;
create policy school_profile_staff_read on public.school_profile for select to authenticated
 using (erp_private.staff() and erp_private.school_member(school_id));
create policy school_profile_staff_insert on public.school_profile for insert to authenticated
 with check (erp_private.staff() and erp_private.school_member(school_id));
create policy school_profile_staff_update on public.school_profile for update to authenticated
 using (erp_private.staff() and erp_private.school_member(school_id))
 with check (erp_private.staff() and erp_private.school_member(school_id));
grant select, insert, update on public.school_profile to authenticated;

-- Audit against the actor's current session (the table itself has no session).
create function erp_private.audit_school_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare s text;
begin
 if tg_op='UPDATE' and to_jsonb(new)=to_jsonb(old) then return new; end if;
 select session_id into s from public.profiles where id=auth.uid() limit 1;
 if s is not null then
  insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
  values(new.school_id,s,auth.uid(),tg_op,'school_profile',new.school_id);
 end if;
 return new;
end $$;
revoke all on function erp_private.audit_school_profile() from public, anon;
grant execute on function erp_private.audit_school_profile() to authenticated;
create trigger audit_school_profile after insert or update on public.school_profile
 for each row execute function erp_private.audit_school_profile();

-- Academic-session dates: additive nullable columns, order checked, staff-only
-- writes, audited as their own trigger (capture_change needs a session_id
-- column this table does not have).
alter table public.academic_sessions add column if not exists starts_on date;
alter table public.academic_sessions add column if not exists ends_on date;
alter table public.academic_sessions drop constraint if exists session_dates_order;
alter table public.academic_sessions add constraint session_dates_order
 check (starts_on is null or ends_on is null or starts_on<=ends_on);
create policy session_staff_dates on public.academic_sessions for update to authenticated
 using (erp_private.staff() and erp_private.context_ok(school_id,id))
 with check (erp_private.staff() and erp_private.context_ok(school_id,id));
grant update(starts_on, ends_on) on public.academic_sessions to authenticated;

create function erp_private.audit_session_dates() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(new.school_id,new.id,auth.uid(),'SESSION_DATES_UPDATED','academic_sessions',new.id);
 return new;
end $$;
revoke all on function erp_private.audit_session_dates() from public, anon;
grant execute on function erp_private.audit_session_dates() to authenticated;
create trigger audit_session_dates after update on public.academic_sessions
 for each row when (old.starts_on is distinct from new.starts_on or old.ends_on is distinct from new.ends_on)
 execute function erp_private.audit_session_dates();
commit;
