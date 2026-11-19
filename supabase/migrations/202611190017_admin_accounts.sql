begin;
-- Admin account management support (migration 17).
-- The admin-accounts edge function (service role) creates auth users, resets
-- passwords and deactivates accounts. It audits into the existing audit_logs
-- (table_name='accounts'). This migration adds the deactivation marker and,
-- critically, makes deactivation real: a banned user's already-issued JWT
-- still verifies at the API gateway, so every tenant/role helper below now
-- treats a deactivated profile as having NO access. Data access ends with the
-- flag, not with token expiry.
-- Apply AFTER 202611180016_delete_audit.sql. No secrets in this file.

-- 1. Deactivation marker. Set/cleared only by the edge function (service role).
alter table public.profiles add column if not exists deactivated_at timestamptz;

-- 2. Helper hardening: deactivated profiles lose all data access immediately.
create or replace function erp_private.has_role(roles public.erp_role[]) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.deactivated_at is null and p.role=any(roles))
$$;

create or replace function erp_private.context_ok(s text, a text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.deactivated_at is null and p.school_id=s and p.session_id=a)
$$;

create or replace function erp_private.school_member(s text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.deactivated_at is null and p.school_id=s)
$$;

create or replace function erp_private.own_student(st text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.students s join public.profiles p on p.id=auth.uid() and p.deactivated_at is null and p.school_id=s.school_id and p.session_id=s.session_id
 where s.id=st and (s.profile_id=auth.uid() or exists(select 1 from public.parent_student_links l where l.student_id=s.id and l.parent_id=auth.uid())))
$$;

create or replace function erp_private.teaches(sec text) returns boolean language sql stable security definer set search_path='' as $$
 select erp_private.has_role(array['TEACHER','CLASS_TEACHER']::public.erp_role[]) and exists(
 select 1 from public.section_teachers t join public.profiles p on p.id=auth.uid() and p.deactivated_at is null and p.school_id=t.school_id and p.session_id=t.session_id
 where t.section_id=sec and t.profile_id=auth.uid())
$$;

-- Function privileges are unchanged by CREATE OR REPLACE (grants persist).
commit;
