-- 202612120027_mfa_aal2_and_parent_login_ids
-- Reason: privileged writes must not be possible from an aal1 session (password only),
-- and parents must be able to receive a School Code + Login ID like teachers and students.
-- 1. erp_private.aal2() reads the GoTrue assurance level from the request JWT claims.
-- 2. A BEFORE INSERT/UPDATE/DELETE trigger on staff-managed tables rejects writes by an
--    active ADMIN/PRINCIPAL whose session is not aal2. Service-role calls (no auth.uid())
--    and non-staff roles (teachers, students, parents, accountants) are unchanged, so
--    teacher attendance/marks, parent leave requests and read access keep working.
-- 3. assign_login_id and resolve_login_id now include PARENT. ADMIN/PRINCIPAL still cannot
--    receive a Login ID, so the panel MFA path cannot be bypassed.
-- Rollback: drop the triggers, then drop the three functions; recreate migration 25 bodies.
begin;

create or replace function erp_private.aal2() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare claims text; a text;
begin
 claims := nullif(current_setting('request.jwt.claims', true), '');
 if claims is not null then
  begin
   a := claims::jsonb ->> 'aal';
  exception when others then
   a := null;
  end;
 end if;
 if a is null then
  a := nullif(current_setting('request.jwt.claim.aal', true), '');
 end if;
 return a = 'aal2';
end $$;
revoke all on function erp_private.aal2() from public, anon;
grant execute on function erp_private.aal2() to authenticated;

create or replace function erp_private.staff_write() returns boolean
language sql stable security definer set search_path='' as $$
 select erp_private.staff() and erp_private.aal2()
$$;
revoke all on function erp_private.staff_write() from public, anon;
grant execute on function erp_private.staff_write() to authenticated;

create or replace function erp_private.require_staff_aal2() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and erp_private.staff() and not erp_private.aal2() then
  raise exception 'Two-step verification is required for this change' using errcode='42501';
 end if;
 if tg_op = 'DELETE' then return old; end if;
 return new;
end $$;
revoke all on function erp_private.require_staff_aal2() from public, anon, authenticated;

do $$
declare t text;
begin
 foreach t in array array[
  'classes','sections','section_teachers','students','teachers','parent_student_links',
  'subjects','timetables','assignments','exams','study_materials','attendance','marks',
  'fee_records','notices','leave_requests','events','transport_routes','library_books',
  'inventory','school_profile','expenses','fee_structure_drafts','fee_publication_approvals',
  'offline_fee_receipts','pta_members','pta_meetings','admission_applications',
  'admission_documents','admission_status_events','account_login_ids','school_login_codes',
  'school_payment_settings'
 ] loop
  execute format('drop trigger if exists require_staff_aal2 on public.%I', t);
  execute format('create trigger require_staff_aal2 before insert or update or delete on public.%I for each row execute function erp_private.require_staff_aal2()', t);
 end loop;
end $$;

-- Login IDs now cover parents as well.
create or replace function public.assign_login_id(p_user uuid, p_login_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; t public.profiles; v text := upper(btrim(coalesce(p_login_id, ''))); prev text;
begin
 select * into a from public.profiles where id = auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found then raise exception 'Only an active Admin or Principal can assign Login IDs' using errcode = '42501'; end if;
 if v !~ '^[A-Z0-9][A-Z0-9._-]{1,31}$' then
  raise exception 'Login ID must be 2 to 32 characters: letters, digits, dot, dash or underscore' using errcode = '22023'; end if;
 select * into t from public.profiles where id = p_user and school_id = a.school_id;
 if not found then raise exception 'Account not found in this school' using errcode = 'P0002'; end if;
 -- Admin and Principal sign in by email and must keep the MFA path; teachers, students and parents may use an ID.
 if t.role not in ('TEACHER','CLASS_TEACHER','STUDENT','PARENT') then
  raise exception 'Login IDs are for Teacher, Student and Parent accounts only' using errcode = '23514'; end if;
 if t.deactivated_at is not null then raise exception 'That account is deactivated' using errcode = '23514'; end if;
 select login_id into prev from public.account_login_ids where user_id = p_user for update;
 begin
  insert into public.account_login_ids(user_id, school_id, login_id, assigned_by) values (p_user, a.school_id, v, a.id)
  on conflict (user_id) do update set login_id = excluded.login_id, assigned_by = excluded.assigned_by, assigned_at = now();
 exception when unique_violation then
  raise exception 'That Login ID is already used in this school' using errcode = '23505';
 end;
 if prev is distinct from v then
  insert into public.audit_logs(school_id, session_id, actor_id, action, table_name, record_id)
  values (a.school_id, a.session_id, a.id, 'LOGIN_ID_ASSIGNED', 'account_login_ids', p_user::text);
 end if;
 return jsonb_build_object('user_id', p_user, 'login_id', v, 'previous', prev);
end $$;
revoke all on function public.assign_login_id(uuid, text) from public, anon;
grant execute on function public.assign_login_id(uuid, text) to authenticated;

create or replace function public.resolve_login_id(p_school_code text, p_login_id text, p_client_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 c text := upper(btrim(coalesce(p_school_code, '')));
 v text := upper(btrim(coalesce(p_login_id, '')));
 id_bucket text; client_bucket text; minute_start timestamptz; id_used bigint; client_used bigint;
 uid uuid; mail text;
begin
 if length(c) > 12 or length(v) > 32 or length(coalesce(p_client_key, '')) > 200 then
  return jsonb_build_object('status', 'not_found'); end if;
 id_bucket := encode(extensions.digest('id:' || c || '/' || v, 'sha256'), 'hex');
 client_bucket := encode(extensions.digest('client:' || coalesce(p_client_key, 'unknown'), 'sha256'), 'hex');
 perform pg_advisory_xact_lock(hashtextextended('login-lookup:' || id_bucket, 0));
 minute_start := date_trunc('minute', clock_timestamp());
 delete from public.login_lookup_limits where window_start < minute_start - interval '1 day';
 select coalesce(sum(requests), 0) into id_used from public.login_lookup_limits
  where bucket = id_bucket and window_start > minute_start - interval '15 minutes';
 select coalesce(sum(requests), 0) into client_used from public.login_lookup_limits
  where bucket = client_bucket and window_start > minute_start - interval '15 minutes';
 if id_used >= 10 or client_used >= 30 then return jsonb_build_object('status', 'limited'); end if;
 insert into public.login_lookup_limits(bucket, window_start, requests) values (id_bucket, minute_start, 1), (client_bucket, minute_start, 1)
 on conflict (bucket, window_start) do update set requests = public.login_lookup_limits.requests + 1;

 select l.user_id, u.email into uid, mail
 from public.school_login_codes s
 join public.account_login_ids l on l.school_id = s.school_id and l.login_id = v
 join public.profiles p on p.id = l.user_id and p.school_id = s.school_id
  and p.deactivated_at is null and p.role in ('TEACHER','CLASS_TEACHER','STUDENT','PARENT')
 join auth.users u on u.id = l.user_id
 where s.code = c;
 if uid is null or mail is null or mail = '' then return jsonb_build_object('status', 'not_found'); end if;
 return jsonb_build_object('status', 'ok', 'user_id', uid, 'email', mail);
end $$;
revoke all on function public.resolve_login_id(text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_login_id(text, text, text) to service_role;

commit;
