-- Proposed synthetic operator-reviewed school onboarding.
--
-- A confirmed Auth identity without a school profile may submit ONE onboarding
-- request for itself. A separate operator (a different confirmed identity) must
-- approve or reject it, and only an approved request can be activated. Activation
-- reuses the existing service-only public.provision_school() contract, so no new
-- school/profile write path is introduced.
--
-- This is a proposed showcase procedure, NOT an adopted real-school policy:
-- ownership evidence is recorded, not judged automatically; the operator decides.
-- Open self-provisioning is deliberately not exposed: the request stays SUBMITTED
-- until an independent operator decision, and only service_role may decide.
--
-- States: SUBMITTED -> APPROVED|REJECTED; APPROVED -> ACTIVATED. A REJECTED request
-- may be re-submitted by the same identity (same row, version + 1). A request that
-- is SUBMITTED or APPROVED cannot be edited or duplicated. ACTIVATED is terminal.
--
-- Rollback: revoke EXECUTE from service_role/authenticated, then drop the three
-- functions and the table. Keep any activated schools, sessions, profiles, audit
-- rows and request rows they reference. No existing object is altered.

begin;

create table public.school_onboarding_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete restrict,
  school_id text not null check (school_id ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  school_name text not null check (char_length(btrim(school_name)) between 3 and 160),
  session_id text not null check (session_id ~ '^[a-z0-9][a-z0-9_-]{2,95}$'),
  session_name text not null check (char_length(btrim(session_name)) between 3 and 100),
  principal_name text not null check (char_length(btrim(principal_name)) between 3 and 120),
  principal_email text not null check (principal_email ~ '^[^ @]+@[^ @]+[.][^ @]+$'),
  ownership_evidence text not null check (char_length(btrim(ownership_evidence)) between 8 and 500),
  state text not null default 'SUBMITTED'
    check (state in ('SUBMITTED','APPROVED','REJECTED','ACTIVATED')),
  version integer not null default 1 check (version > 0),
  decision_note text not null default '' check (char_length(decision_note) <= 1000),
  decided_by uuid references auth.users(id) on delete restrict,
  decided_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (requester_id),
  check (state <> 'REJECTED' or (decided_by is not null and decided_at is not null)),
  check (state <> 'APPROVED' or (decided_by is not null and decided_at is not null)),
  check (state <> 'ACTIVATED' or (decided_by is not null and decided_at is not null and activated_at is not null))
);
create unique index school_onboarding_active_school
  on public.school_onboarding_requests (school_id) where state <> 'REJECTED';
create unique index school_onboarding_active_session
  on public.school_onboarding_requests (session_id) where state <> 'REJECTED';
create index school_onboarding_state on public.school_onboarding_requests (state, created_at);

alter table public.school_onboarding_requests enable row level security;
revoke all on public.school_onboarding_requests from public, anon, authenticated;
grant select on public.school_onboarding_requests to authenticated;
create policy school_onboarding_read_own on public.school_onboarding_requests
  for select to authenticated using (requester_id = auth.uid());

-- Submit (or re-submit after rejection) one request for the signed-in identity.
create function public.submit_school_onboarding(
  p_school_id text, p_school_name text, p_session_id text, p_session_name text,
  p_principal_name text, p_ownership_evidence text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  identity_email text;
  existing public.school_onboarding_requests%rowtype;
  saved public.school_onboarding_requests%rowtype;
  v_school_name text := btrim(coalesce(p_school_name, ''));
  v_session_name text := btrim(coalesce(p_session_name, ''));
  v_principal_name text := btrim(coalesce(p_principal_name, ''));
  v_evidence text := btrim(coalesce(p_ownership_evidence, ''));
begin
  if caller is null then
    raise exception 'A confirmed sign-in is required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 0));

  select lower(email) into identity_email from auth.users
  where id = caller and email_confirmed_at is not null;
  if identity_email is null then
    raise exception 'A confirmed sign-in is required' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles where id = caller) then
    raise exception 'This account already belongs to a school' using errcode = '23505';
  end if;

  if coalesce(p_school_id, '') !~ '^[a-z0-9][a-z0-9_-]{2,63}$'
    or coalesce(p_session_id, '') !~ '^[a-z0-9][a-z0-9_-]{2,95}$'
    or length(v_school_name) not between 3 and 160
    or length(v_session_name) not between 3 and 100
    or length(v_principal_name) not between 3 and 120
    or length(v_evidence) not between 8 and 500
  then
    raise exception 'Invalid onboarding request fields' using errcode = '22023';
  end if;

  select * into existing from public.school_onboarding_requests
  where requester_id = caller for update;

  if found then
    if existing.state = 'ACTIVATED' then
      return jsonb_build_object('request_id', existing.id, 'state', existing.state,
        'version', existing.version, 'created', false, 'idempotent', true);
    end if;
    if existing.state in ('SUBMITTED', 'APPROVED') then
      if existing.state = 'SUBMITTED'
        and existing.school_id = p_school_id and existing.school_name = v_school_name
        and existing.session_id = p_session_id and existing.session_name = v_session_name
        and existing.principal_name = v_principal_name and existing.principal_email = identity_email
        and existing.ownership_evidence = v_evidence
      then
        return jsonb_build_object('request_id', existing.id, 'state', existing.state,
          'version', existing.version, 'created', false, 'idempotent', true);
      end if;
      raise exception 'An onboarding request is already pending for this account' using errcode = '23505';
    end if;
    -- REJECTED: allow one fresh attempt on the same row.
    update public.school_onboarding_requests
    set school_id = p_school_id, school_name = v_school_name,
        session_id = p_session_id, session_name = v_session_name,
        principal_name = v_principal_name, principal_email = identity_email,
        ownership_evidence = v_evidence, state = 'SUBMITTED',
        decision_note = '', decided_by = null, decided_at = null, activated_at = null,
        version = version + 1, updated_at = now()
    where id = existing.id returning * into saved;
    return jsonb_build_object('request_id', saved.id, 'state', saved.state,
      'version', saved.version, 'created', false, 'reopened', true);
  end if;

  if exists (select 1 from public.schools where id = p_school_id)
    or exists (select 1 from public.academic_sessions where id = p_session_id)
  then
    raise exception 'That school or session ID is already in use' using errcode = '23505';
  end if;

  insert into public.school_onboarding_requests
    (requester_id, school_id, school_name, session_id, session_name,
     principal_name, principal_email, ownership_evidence)
  values (caller, p_school_id, v_school_name, p_session_id, v_session_name,
     v_principal_name, identity_email, v_evidence)
  returning * into saved;
  return jsonb_build_object('request_id', saved.id, 'state', saved.state,
    'version', saved.version, 'created', true);
end;
$$;

-- Operator decision. service_role only; the operator identity is recorded and must
-- differ from the requester. Passing an operator ID the caller is not authorised to
-- use is an operational control outside this function: keep the service secret with
-- the operator only.
create function public.review_school_onboarding(
  p_request uuid, p_operator_id uuid, p_decision text, p_note text, p_expected_version integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  operator_email text;
  target public.school_onboarding_requests%rowtype;
  note text := btrim(coalesce(p_note, ''));
begin
  select lower(email) into operator_email from auth.users
  where id = p_operator_id and email_confirmed_at is not null;
  if operator_email is null then
    raise exception 'A confirmed operator identity is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('APPROVED', 'REJECTED') then
    raise exception 'Decision must be APPROVED or REJECTED' using errcode = '22023';
  end if;
  if length(note) > 1000 or (p_decision = 'REJECTED' and length(note) < 3) then
    raise exception 'A rejection needs a short reason' using errcode = '22023';
  end if;

  select * into target from public.school_onboarding_requests where id = p_request for update;
  if not found then
    raise exception 'Onboarding request not found' using errcode = 'P0002';
  end if;
  if target.requester_id = p_operator_id then
    raise exception 'An independent operator is required' using errcode = '42501';
  end if;
  if target.state <> 'SUBMITTED' then
    raise exception 'Only a submitted request can be reviewed' using errcode = '23514';
  end if;
  if target.version <> p_expected_version then
    raise exception 'The request changed; reload before retrying' using errcode = '40001';
  end if;

  update public.school_onboarding_requests
  set state = p_decision, decision_note = note, decided_by = p_operator_id,
      decided_at = now(), version = version + 1, updated_at = now()
  where id = target.id returning * into target;

  return jsonb_build_object('request_id', target.id, 'state', target.state,
    'version', target.version, 'decided_by', target.decided_by, 'decided_at', target.decided_at);
end;
$$;

-- Activation. service_role only, independent operator, approved request, and the
-- existing canonical provision_school() performs every school/profile write.
create function public.activate_school_onboarding(
  p_request uuid, p_operator_id uuid, p_expected_version integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  operator_email text;
  target public.school_onboarding_requests%rowtype;
  provisioned jsonb;
begin
  select lower(email) into operator_email from auth.users
  where id = p_operator_id and email_confirmed_at is not null;
  if operator_email is null then
    raise exception 'A confirmed operator identity is required' using errcode = '42501';
  end if;

  select * into target from public.school_onboarding_requests where id = p_request for update;
  if not found then
    raise exception 'Onboarding request not found' using errcode = 'P0002';
  end if;
  if target.requester_id = p_operator_id then
    raise exception 'An independent operator is required' using errcode = '42501';
  end if;
  if target.state = 'ACTIVATED' then
    return jsonb_build_object('request_id', target.id, 'state', target.state,
      'version', target.version, 'school_id', target.school_id, 'session_id', target.session_id,
      'principal_id', target.requester_id, 'created', false, 'idempotent', true);
  end if;
  if target.state <> 'APPROVED' then
    raise exception 'The request must be approved before activation' using errcode = '23514';
  end if;
  if target.version <> p_expected_version then
    raise exception 'The request changed; reload before retrying' using errcode = '40001';
  end if;

  provisioned := public.provision_school(target.school_id, target.school_name,
    target.session_id, target.session_name, target.requester_id,
    target.principal_name, target.principal_email);

  update public.school_onboarding_requests
  set state = 'ACTIVATED', activated_at = now(), version = version + 1, updated_at = now()
  where id = target.id returning * into target;

  insert into public.audit_logs (school_id, session_id, actor_id, action, table_name, record_id)
  values (target.school_id, target.session_id, p_operator_id,
    'OPERATOR_ACTIVATED_SCHOOL_ONBOARDING', 'school_onboarding_requests', target.id);

  return provisioned || jsonb_build_object('request_id', target.id, 'state', target.state,
    'version', target.version, 'activated_at', target.activated_at, 'created', false);
end;
$$;

revoke all on function public.submit_school_onboarding(text,text,text,text,text,text) from public, anon, service_role;
grant execute on function public.submit_school_onboarding(text,text,text,text,text,text) to authenticated;
revoke all on function public.review_school_onboarding(uuid,uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.review_school_onboarding(uuid,uuid,text,text,integer) to service_role;
revoke all on function public.activate_school_onboarding(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.activate_school_onboarding(uuid,uuid,integer) to service_role;

commit;
