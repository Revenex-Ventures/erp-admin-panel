-- Proposed opt-in Principal recovery. Recovery authority is provisioned explicitly by
-- the project operator. Changes to Auth factors run through a leased, audited case.
begin;

create table erp_private.principal_recovery_authorities (
 school_id text not null references public.schools(id),
 user_id uuid not null references public.profiles(id),
 authority text not null check (authority in ('VERIFY','APPROVE')),
 primary key(school_id,user_id)
);

create table erp_private.principal_recovery_cases (
 id uuid primary key default gen_random_uuid(),
 school_id text not null references public.schools(id),
 session_id text not null references public.academic_sessions(id),
 target_id uuid not null references public.profiles(id),
 verifier_id uuid not null references public.profiles(id),
 approver_id uuid references public.profiles(id),
 evidence_ref text not null check (evidence_ref ~ '^[A-Za-z0-9_-]{6,60}$'),
 state text not null default 'PENDING' check (state in ('PENDING','REJECTED','EXPIRED','APPLYING','COMPLETE')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 finished_at timestamptz,
 lease_id uuid,
 lease_until timestamptz,
 check (target_id<>verifier_id and approver_id is distinct from target_id and approver_id is distinct from verifier_id)
);

create unique index principal_recovery_one_open_case on erp_private.principal_recovery_cases(target_id)
 where state in ('PENDING','APPLYING');
create index principal_recovery_completion_history on erp_private.principal_recovery_cases(target_id,finished_at desc)
 where state='COMPLETE';

revoke all on erp_private.principal_recovery_authorities, erp_private.principal_recovery_cases from public,anon,authenticated;

-- Recovery-pending and older credentials cannot use normal tenant context. A fresh
-- password-only Principal may still select their own profile to start TOTP enrollment.
create function erp_private.principal_recovery_allowed(p_user uuid,p_aal text,p_verified text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists (
  select 1 from erp_private.principal_recovery_cases c
  where c.target_id=p_user and (
   c.state='APPLYING' or (c.state='COMPLETE' and (
    coalesce(p_aal,'')<>'aal2'
    or case when p_verified ~ '^[0-9]{1,12}$'
      then p_verified::numeric <= extract(epoch from c.finished_at)
      else true end
   ))
  )
 )
$$;
revoke all on function erp_private.principal_recovery_allowed(uuid,text,text) from public,anon,authenticated;

create function erp_private.principal_recovery_access() returns boolean
language sql stable security definer set search_path='' as $$
 select erp_private.principal_recovery_allowed(auth.uid(),
  coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal',
   nullif(current_setting('request.jwt.claim.aal',true),'')),
  (select max((method->>'timestamp')::numeric)::text
   from jsonb_array_elements(case when jsonb_typeof(claims->'amr')='array' then claims->'amr' else '[]'::jsonb end) method
   where method->>'method' in ('totp','mfa/totp') and method->>'timestamp' ~ '^[0-9]{1,12}$'))
 from (select nullif(current_setting('request.jwt.claims',true),'')::jsonb claims) jwt
$$;

create function public.principal_recovery_actor_allowed(p_actor uuid,p_aal text,p_verified text) returns boolean
language sql stable security definer set search_path='' as $$
 select erp_private.principal_recovery_allowed(p_actor,p_aal,p_verified)
$$;
revoke all on function public.principal_recovery_actor_allowed(uuid,text,text) from public,anon,authenticated;
grant execute on function public.principal_recovery_actor_allowed(uuid,text,text) to service_role;

create or replace function erp_private.aal2() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal',
  nullif(current_setting('request.jwt.claim.aal',true),'')) = 'aal2',false)
  and erp_private.principal_recovery_access()
$$;

revoke all on function erp_private.principal_recovery_access() from public,anon;
grant execute on function erp_private.principal_recovery_access() to authenticated;

create or replace function erp_private.has_role(roles public.erp_role[]) returns boolean
language sql stable security definer set search_path='' as $$
 select erp_private.principal_recovery_access() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.deactivated_at is null and p.role=any(roles))
$$;

create or replace function erp_private.context_ok(s text, a text) returns boolean
language sql stable security definer set search_path='' as $$
 select erp_private.principal_recovery_access() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.deactivated_at is null and p.school_id=s and p.session_id=a)
$$;

create or replace function erp_private.school_member(s text) returns boolean
language sql stable security definer set search_path='' as $$
 select erp_private.principal_recovery_access() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.deactivated_at is null and p.school_id=s)
$$;

create or replace function erp_private.own_student(st text) returns boolean language sql stable security definer set search_path='' as $$
 select erp_private.principal_recovery_access() and exists(select 1 from public.students s join public.profiles p on p.id=auth.uid() and p.deactivated_at is null and p.school_id=s.school_id and p.session_id=s.session_id
 where s.id=st and (s.profile_id=auth.uid() or exists(select 1 from public.parent_student_links l where l.student_id=s.id and l.parent_id=auth.uid())))
$$;

create or replace function erp_private.teaches(sec text) returns boolean language sql stable security definer set search_path='' as $$
 select erp_private.has_role(array['TEACHER','CLASS_TEACHER']::public.erp_role[]) and exists(
 select 1 from public.section_teachers t join public.profiles p on p.id=auth.uid() and p.deactivated_at is null and p.school_id=t.school_id and p.session_id=t.session_id
 where t.section_id=sec and t.profile_id=auth.uid())
$$;

-- Preserve each existing school/role policy. Add a restrictive recovery condition
-- to the exposed tables and private Storage. profiles retains an own-row login path.
do $$
declare t record;
begin
 for t in
  select n.nspname schema_name,c.relname table_name from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where c.relrowsecurity and c.relkind in ('r','p')
   and (n.nspname='public' or (n.nspname='storage' and c.relname='objects'))
 loop
  if t.schema_name='public' and t.table_name='profiles' then
   create policy principal_recovery_scope on public.profiles as restrictive for select to authenticated
    using (id=auth.uid() or erp_private.principal_recovery_access());
  else
   execute format('create policy principal_recovery_scope on %I.%I as restrictive for all to authenticated using (erp_private.principal_recovery_access()) with check (erp_private.principal_recovery_access())',t.schema_name,t.table_name);
  end if;
 end loop;
end $$;

-- Routine school account administration cannot reset the credentials of the two
-- accounts trusted to recover Principals. Their own recovery is operator controlled.
create function public.principal_recovery_is_authority(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from erp_private.principal_recovery_authorities where user_id=p_user)
$$;
revoke all on function public.principal_recovery_is_authority(uuid) from public,anon,authenticated;
grant execute on function public.principal_recovery_is_authority(uuid) to service_role;

-- Called only with the identity and AAL of an Auth-validated Edge bearer.
create function public.principal_recovery_manage(
 p_actor uuid, p_aal text, p_action text, p_target uuid, p_case uuid, p_evidence text, p_lease uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a public.profiles; t public.profiles; c erp_private.principal_recovery_cases;
 authority text; event text; stamp timestamptz:=clock_timestamp();
begin
 select * into a from public.profiles where id=p_actor and role='ADMIN' and deactivated_at is null;
 select r.authority into authority from erp_private.principal_recovery_authorities r
 where r.school_id=a.school_id and r.user_id=a.id;
 if authority is null or p_aal is distinct from 'aal2' then
  raise exception 'Principal recovery authority required' using errcode='42501';
 end if;
 if p_action='list' then
  return jsonb_build_object('authority',authority,'cases',coalesce((
   select jsonb_agg(to_jsonb(item) order by item.created_at desc) from (
    select id,target_id,verifier_id,approver_id,evidence_ref,
     case when state='PENDING' and expires_at<=stamp then 'EXPIRED' else state end state,created_at,expires_at
    from erp_private.principal_recovery_cases where school_id=a.school_id and session_id=a.session_id
    order by created_at desc limit 100
   ) item
  ),'[]'::jsonb));
 end if;
 if p_action='start' then
  if authority<>'VERIFY' or p_target=p_actor then
   raise exception 'Independent identity verifier required' using errcode='42501';
  end if;
  if coalesce(p_evidence,'') !~ '^[A-Za-z0-9_-]{6,60}$' then
   raise exception 'Use the approved identity verification case reference' using errcode='23514';
  end if;
  select * into t from public.profiles where id=p_target and school_id=a.school_id
   and session_id=a.session_id and role='PRINCIPAL' and deactivated_at is null for update;
  if not found then raise exception 'Active Principal not found' using errcode='42501'; end if;
  update erp_private.principal_recovery_cases set state='EXPIRED'
   where target_id=p_target and state='PENDING' and expires_at<=stamp;
  select * into c from erp_private.principal_recovery_cases where target_id=p_target and state in ('PENDING','APPLYING');
  if found then raise exception 'Principal already has an open recovery case' using errcode='23514'; end if;
  if exists (select 1 from erp_private.principal_recovery_cases where target_id=p_target
   and created_at>stamp-interval '1 day' group by target_id having count(*)>=3) then
   raise exception 'Daily Principal recovery limit reached' using errcode='23514';
  end if;
  insert into erp_private.principal_recovery_cases(school_id,session_id,target_id,verifier_id,evidence_ref,expires_at)
  values(a.school_id,a.session_id,p_target,a.id,p_evidence,stamp+interval '30 minutes') returning * into c;
  event:='PRINCIPAL_RECOVERY_VERIFIED';
 else
  if authority<>'APPROVE' then raise exception 'Independent approver required' using errcode='42501'; end if;
  select * into c from erp_private.principal_recovery_cases where id=p_case and school_id=a.school_id
   and session_id=a.session_id for update;
  if not found or p_actor in (c.target_id,c.verifier_id)
   or (c.approver_id is not null and c.approver_id<>p_actor) then
   raise exception 'Principal recovery case access denied' using errcode='42501';
  end if;
  stamp:=clock_timestamp();
  if c.state='PENDING' and c.expires_at<=stamp then
   update erp_private.principal_recovery_cases set state='EXPIRED' where id=c.id returning * into c;
   event:='PRINCIPAL_RECOVERY_EXPIRED';
  elsif p_action='reject' and c.state='PENDING' then
   update erp_private.principal_recovery_cases set state='REJECTED',approver_id=a.id where id=c.id returning * into c;
   event:='PRINCIPAL_RECOVERY_REJECTED';
  elsif p_action='claim' and (c.state='PENDING' or (c.state='APPLYING' and c.lease_until<=stamp)) then
   if c.state='PENDING' and not exists (
    select 1 from erp_private.principal_recovery_authorities r join public.profiles p on p.id=r.user_id
    where r.school_id=c.school_id and r.user_id=c.verifier_id and r.authority='VERIFY'
      and p.school_id=c.school_id and p.session_id=c.session_id and p.role='ADMIN' and p.deactivated_at is null
   ) then raise exception 'Identity verification authority is no longer active' using errcode='42501'; end if;
   if not exists (select 1 from public.profiles where id=c.target_id and school_id=c.school_id
    and session_id=c.session_id and role='PRINCIPAL' and deactivated_at is null) then
    raise exception 'Principal access changed' using errcode='42501';
   end if;
   update public.push_devices set revoked_at=stamp,updated_at=stamp where user_id=c.target_id and revoked_at is null;
   update erp_private.principal_recovery_cases set state='APPLYING',approver_id=a.id,
    lease_id=gen_random_uuid(),lease_until=stamp+interval '2 minutes' where id=c.id returning * into c;
   event:='PRINCIPAL_RECOVERY_CLAIMED';
  elsif p_action in ('complete','retry') and c.state='APPLYING' and c.lease_id=p_lease and c.lease_until>stamp then
   update erp_private.principal_recovery_cases set
    state=case when p_action='complete' then 'COMPLETE' else 'APPLYING' end,
    finished_at=case when p_action='complete' then stamp else null end,
    lease_id=null,lease_until=stamp+interval '30 seconds' where id=c.id returning * into c;
   event:=case when p_action='complete' then 'PRINCIPAL_RECOVERY_COMPLETED' else 'PRINCIPAL_RECOVERY_RETRY_REQUIRED' end;
  else
   raise exception 'Recovery case changed or approval is already being processed' using errcode='23514';
  end if;
 end if;
 insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id)
 values(c.school_id,c.session_id,a.id,event,'principal_recovery_cases',c.id::text);
 return jsonb_build_object('id',c.id,'target_id',c.target_id,'state',c.state,
  'lease',case when event='PRINCIPAL_RECOVERY_CLAIMED' then c.lease_id else null end);
end $$;
revoke all on function public.principal_recovery_manage(uuid,text,text,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.principal_recovery_manage(uuid,text,text,uuid,uuid,text,uuid) to service_role;

commit;
