-- Apply ONLY after the canonical migrations in the dedicated, disposable
-- revenex-acceptance-local stack. This file is deliberately outside migrations.
-- It changes local authorization policy; it never changes JWT claims or production SQL.
begin;

do $$
begin
  if current_user <> 'postgres'
     or exists (select 1 from public.profiles where school_id <> 'revenex_acceptance')
     or (select count(*) from public.profiles where school_id = 'revenex_acceptance'
         and session_id = 'revenex_acceptance_2026' and email like '%@revenex.test') < 6
     or not exists (select 1 from public.school_login_codes where school_id = 'revenex_acceptance' and code = 'RVXTEST')
  then
    raise exception 'Demo overlay requires the isolated synthetic Revenex stack' using errcode = '42501';
  end if;
end $$;

create table if not exists erp_private.revenex_demo_stack (
  school_id text primary key references public.schools(id),
  installed_at timestamptz not null default now()
);
revoke all on erp_private.revenex_demo_stack from public, anon, authenticated, service_role;
insert into erp_private.revenex_demo_stack(school_id) values ('revenex_acceptance')
on conflict (school_id) do nothing;

create or replace function public.revenex_demo_mode() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.role() = 'authenticated' and exists (
    select 1 from public.profiles p
    join erp_private.revenex_demo_stack d on d.school_id = p.school_id
    where p.id = auth.uid() and p.deactivated_at is null
      and p.school_id = 'revenex_acceptance' and p.session_id = 'revenex_acceptance_2026'
  )
$$;
revoke all on function public.revenex_demo_mode() from public, anon;
grant execute on function public.revenex_demo_mode() to authenticated;

create or replace function erp_private.demo_password_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.revenex_demo_mode()
    and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') = 'aal1'
    and exists (select 1 from public.profiles p where p.id = auth.uid()
      and p.role in ('ADMIN', 'PRINCIPAL') and p.deactivated_at is null)
$$;
revoke all on function erp_private.demo_password_staff() from public, anon, authenticated, service_role;

-- The final MFA hardening migration also gates context_ok() behind an AAL2
-- recovery check. Permit only the same isolated, active synthetic staff account
-- through that helper; tenant and session equality checks remain mandatory.
create or replace function erp_private.context_ok(s text, a text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (erp_private.principal_recovery_access() or erp_private.demo_password_staff())
    and exists (select 1 from public.profiles p where p.id = auth.uid()
      and p.deactivated_at is null and p.school_id = s and p.session_id = a)
$$;

-- Local policy exception. The signed GoTrue JWT remains aal1; no token is forged.
-- Production's erp_private.aal2() definition remains in the canonical migrations.
create or replace function erp_private.aal2() returns boolean
language sql stable security definer set search_path = '' as $$
  select (
    coalesce(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal',
      nullif(current_setting('request.jwt.claim.aal', true), '')) = 'aal2', false)
    and erp_private.principal_recovery_access()
  ) or erp_private.demo_password_staff()
$$;

create or replace function erp_private.demo_service_actor(p_actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    join erp_private.revenex_demo_stack d on d.school_id = p.school_id
    where p.id = p_actor and p.role in ('ADMIN', 'PRINCIPAL') and p.deactivated_at is null
      and p.school_id = 'revenex_acceptance' and p.session_id = 'revenex_acceptance_2026')
$$;
revoke all on function erp_private.demo_service_actor(uuid) from public, anon, authenticated;
grant execute on function erp_private.demo_service_actor(uuid) to service_role;

create or replace function public.revenex_demo_edge_actor(p_actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select erp_private.demo_service_actor(p_actor)
$$;
revoke all on function public.revenex_demo_edge_actor(uuid) from public, anon, authenticated;
grant execute on function public.revenex_demo_edge_actor(uuid) to service_role;

-- Adapt only explicit service-mediated assurance parameters in the local stack.
-- The Edge handlers pass the distinct value demo_password after GoTrue validates
-- an aal1 token; the database verifies the actor belongs to the synthetic school.
do $$
declare item record; definition text; changed text;
begin
  for item in select * from (values
    ('public.authorize_payment_actor(uuid,text,text)',
      'p_aal=''aal2''',
      '(p_aal=''aal2'' or (p_aal=''demo_password'' and erp_private.demo_service_actor(p_actor_id)))'),
    ('public.set_account_access(uuid,uuid,boolean,text)',
      'p_aal is distinct from ''aal2''',
      '(p_aal is distinct from ''aal2'' and not (p_aal=''demo_password'' and erp_private.demo_service_actor(p_actor_id)))'),
    ('public.claim_fee_refund(uuid,uuid,text)',
      'p_aal is distinct from ''aal2''',
      '(p_aal is distinct from ''aal2'' and not (p_aal=''demo_password'' and erp_private.demo_service_actor(p_actor_id)))'),
    ('public.lookup_fee_refund(uuid,uuid,text)',
      'p_aal is distinct from ''aal2''',
      '(p_aal is distinct from ''aal2'' and not (p_aal=''demo_password'' and erp_private.demo_service_actor(p_actor_id)))'),
    ('public.assign_login_id(uuid,text)',
      't.role not in (''TEACHER'',''CLASS_TEACHER'',''STUDENT'',''PARENT'')',
      't.role not in (''TEACHER'',''CLASS_TEACHER'',''STUDENT'',''PARENT'',''ADMIN'',''PRINCIPAL'',''ACCOUNTANT'')'),
    ('public.resolve_login_id(text,text,text)',
      'p.role in (''TEACHER'',''CLASS_TEACHER'',''STUDENT'',''PARENT'')',
      'p.role in (''TEACHER'',''CLASS_TEACHER'',''STUDENT'',''PARENT'',''ADMIN'',''PRINCIPAL'',''ACCOUNTANT'')')
  ) as v(signature, old_text, new_text) loop
    select pg_get_functiondef(to_regprocedure(item.signature)) into definition;
    if definition is null then
      raise exception 'Demo overlay source contract changed: %', item.signature;
    end if;
    if position(item.old_text in definition) = 0 then
      if position(item.new_text in definition) > 0 then continue; end if;
      raise exception 'Demo overlay source contract changed: %', item.signature;
    end if;
    changed := replace(definition, item.old_text, item.new_text);
    execute changed;
  end loop;
end $$;

-- Synthetic login IDs are local fixture data, scoped to the one demo school.
insert into public.account_login_ids(user_id, school_id, login_id, assigned_by)
select p.id, p.school_id, upper(split_part(p.email, '@', 1)),
  (select id from public.profiles where school_id = 'revenex_acceptance' and role = 'PRINCIPAL' limit 1)
from public.profiles p
where p.school_id = 'revenex_acceptance' and p.email in (
  'principal@revenex.test', 'teacher@revenex.test', 'student@revenex.test',
  'parent@revenex.test', 'admin@revenex.test', 'accountant@revenex.test'
)
on conflict (user_id) do update set login_id = excluded.login_id, assigned_by = excluded.assigned_by;

commit;
