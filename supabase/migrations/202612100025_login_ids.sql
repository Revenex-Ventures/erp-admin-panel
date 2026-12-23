-- 202612100025_login_ids
-- Reason: teachers and students sign in with School Code + allocated Login ID + password
-- (decision: docs/decisions/ADR-002-login-ids.md). Supabase Auth password sign-in accepts only
-- email or phone, so the ID is resolved to the account's Auth email on the server by the
-- `login-id` Edge Function through public.resolve_login_id, which only service_role may run.
-- The email is never returned to a client.
-- Additive only: new tables and functions. No Android table, policy or function is changed.
-- Rollback (no data outside these objects is touched):
--   drop function public.resolve_login_id(text,text,text);
--   drop function public.assign_login_id(uuid,text);
--   drop function public.release_login_id(uuid);
--   drop function public.set_school_login_code(text);
--   drop table public.login_lookup_limits, public.account_login_ids, public.school_login_codes;
begin;

-- One public School Code per school. Letters and digits, stored upper case.
create table public.school_login_codes (
 school_id text primary key references public.schools on delete cascade,
 code text not null unique check (code ~ '^[A-Z0-9]{3,12}$'),
 updated_by uuid,
 updated_at timestamptz not null default now()
);
alter table public.school_login_codes enable row level security;
revoke all on public.school_login_codes from public, anon, authenticated;
grant select on public.school_login_codes to authenticated;
create policy school_login_codes_member_read on public.school_login_codes for select to authenticated
 using (erp_private.school_member(school_id));

-- One Login ID per account; unique inside a school, so the same ID may exist in two schools.
create table public.account_login_ids (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 school_id text not null references public.schools on delete cascade,
 login_id text not null check (login_id ~ '^[A-Z0-9][A-Z0-9._-]{1,31}$'),
 assigned_by uuid,
 assigned_at timestamptz not null default now(),
 unique (school_id, login_id)
);
alter table public.account_login_ids enable row level security;
revoke all on public.account_login_ids from public, anon, authenticated;
grant select on public.account_login_ids to authenticated;
-- The account holder sees their own ID; active ADMIN/PRINCIPAL of the same school see all.
create policy account_login_ids_read on public.account_login_ids for select to authenticated
 using (user_id = auth.uid()
   or (erp_private.school_member(school_id) and erp_private.has_role(array['ADMIN','PRINCIPAL']::public.erp_role[])));

-- Lookup throttle for unauthenticated sign-in. Buckets are SHA-256 hashes, so no raw
-- School Code, Login ID or client address is stored. Rows older than a day are pruned.
create table public.login_lookup_limits (
 bucket text not null check (bucket ~ '^[0-9a-f]{64}$'),
 window_start timestamptz not null,
 requests integer not null check (requests >= 1),
 primary key (bucket, window_start)
);
alter table public.login_lookup_limits enable row level security;
revoke all on public.login_lookup_limits from public, anon, authenticated;
grant select on public.login_lookup_limits to service_role;

create function public.set_school_login_code(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; v text := upper(btrim(coalesce(p_code, ''))); prev text;
begin
 select * into a from public.profiles where id = auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found then raise exception 'Only an active Admin or Principal can set the School Code' using errcode = '42501'; end if;
 if v !~ '^[A-Z0-9]{3,12}$' then raise exception 'School Code must be 3 to 12 letters or digits' using errcode = '22023'; end if;
 select code into prev from public.school_login_codes where school_id = a.school_id for update;
 begin
  insert into public.school_login_codes(school_id, code, updated_by) values (a.school_id, v, a.id)
  on conflict (school_id) do update set code = excluded.code, updated_by = excluded.updated_by, updated_at = now();
 exception when unique_violation then
  raise exception 'That School Code is already used by another school' using errcode = '23505';
 end;
 insert into public.audit_logs(school_id, session_id, actor_id, action, table_name, record_id)
 values (a.school_id, a.session_id, a.id, 'SCHOOL_LOGIN_CODE_SET', 'school_login_codes', a.school_id);
 return jsonb_build_object('school_id', a.school_id, 'code', v, 'previous', prev);
end $$;
revoke all on function public.set_school_login_code(text) from public, anon;
grant execute on function public.set_school_login_code(text) to authenticated;

create function public.assign_login_id(p_user uuid, p_login_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; t public.profiles; v text := upper(btrim(coalesce(p_login_id, ''))); prev text;
begin
 select * into a from public.profiles where id = auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found then raise exception 'Only an active Admin or Principal can assign Login IDs' using errcode = '42501'; end if;
 if v !~ '^[A-Z0-9][A-Z0-9._-]{1,31}$' then
  raise exception 'Login ID must be 2 to 32 characters: letters, digits, dot, dash or underscore' using errcode = '22023'; end if;
 select * into t from public.profiles where id = p_user and school_id = a.school_id;
 if not found then raise exception 'Account not found in this school' using errcode = 'P0002'; end if;
 -- Admin, Principal and Parent accounts sign in by email; Admin/Principal must keep the MFA path.
 if t.role not in ('TEACHER','CLASS_TEACHER','STUDENT') then
  raise exception 'Login IDs are for Teacher and Student accounts only' using errcode = '23514'; end if;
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

create function public.release_login_id(p_user uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare a public.profiles;
begin
 select * into a from public.profiles where id = auth.uid() and deactivated_at is null and role in ('ADMIN','PRINCIPAL');
 if not found then raise exception 'Only an active Admin or Principal can remove Login IDs' using errcode = '42501'; end if;
 delete from public.account_login_ids where user_id = p_user and school_id = a.school_id;
 if not found then return false; end if;
 insert into public.audit_logs(school_id, session_id, actor_id, action, table_name, record_id)
 values (a.school_id, a.session_id, a.id, 'LOGIN_ID_RELEASED', 'account_login_ids', p_user::text);
 return true;
end $$;
revoke all on function public.release_login_id(uuid) from public, anon;
grant execute on function public.release_login_id(uuid) to authenticated;

-- Service-only resolver used by the login-id Edge Function before the password grant.
-- Returns {status:'ok', user_id, email} | {status:'not_found'} | {status:'limited'}.
-- Unknown code, unknown ID, deactivated account and wrong role all return 'not_found', and the
-- function counts every lookup the same way, so the result does not depend on whether a
-- record exists until the limit is reached. Limits: 10 per School Code + Login ID and
-- 30 per client key in any 15-minute span.
create function public.resolve_login_id(p_school_code text, p_login_id text, p_client_key text) returns jsonb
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
  and p.deactivated_at is null and p.role in ('TEACHER','CLASS_TEACHER','STUDENT')
 join auth.users u on u.id = l.user_id
 where s.code = c;
 if uid is null or mail is null or mail = '' then return jsonb_build_object('status', 'not_found'); end if;
 return jsonb_build_object('status', 'ok', 'user_id', uid, 'email', mail);
end $$;
revoke all on function public.resolve_login_id(text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_login_id(text, text, text) to service_role;

commit;
