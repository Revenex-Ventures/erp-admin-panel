-- Provision a school only after the operator verifies its founding Principal's Auth identity.
-- Roll back feature access by revoking service_role EXECUTE. Keep schools and audit data.
begin;

create function public.provision_school(
  p_school_id text, p_school_name text, p_session_id text, p_session_name text,
  p_principal_id uuid, p_principal_name text, p_principal_email text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  identity_email text;
  linked public.profiles%rowtype;
  result jsonb;
begin
  if coalesce(p_school_id, '') !~ '^[a-z0-9][a-z0-9_-]{2,63}$'
    or coalesce(p_session_id, '') !~ '^[a-z0-9][a-z0-9_-]{2,95}$'
    or coalesce(length(btrim(p_school_name)), 0) not between 3 and 160
    or coalesce(length(btrim(p_session_name)), 0) not between 3 and 100
    or coalesce(length(btrim(p_principal_name)), 0) not between 3 and 120
    or coalesce(p_principal_email, '') !~ '^[^ @]+@[^ @]+[.][^ @]+$'
  then
    raise exception 'Invalid school provisioning input' using errcode = '22023';
  end if;

  select lower(email) into identity_email from auth.users
  where id = p_principal_id and email_confirmed_at is not null for update;
  if identity_email is distinct from lower(p_principal_email) then
    raise exception 'A confirmed matching Auth identity is required' using errcode = '42501';
  end if;

  result := jsonb_build_object('school_id', p_school_id, 'session_id', p_session_id, 'principal_id', p_principal_id);
  select * into linked from public.profiles where id = p_principal_id;
  if found then
    if linked.school_id = p_school_id and linked.session_id = p_session_id
      and linked.role = 'PRINCIPAL' and linked.email = identity_email
      and linked.deactivated_at is null and linked.name = btrim(p_principal_name)
      and exists (select 1 from public.schools where id = p_school_id and name = btrim(p_school_name))
      and exists (select 1 from public.academic_sessions where id = p_session_id and school_id = p_school_id and name = btrim(p_session_name))
      and exists (select 1 from public.school_profile where school_id = p_school_id)
      and exists (select 1 from public.audit_logs where school_id = p_school_id and session_id = p_session_id
                    and action = 'OPERATOR_PROVISIONED_SCHOOL' and table_name = 'schools' and record_id = p_school_id)
    then return result;
    end if;
    raise exception 'This identity is already linked to a school profile' using errcode = '23505';
  end if;

  insert into public.schools (id, name) values (p_school_id, btrim(p_school_name));
  insert into public.academic_sessions (id, school_id, name) values (p_session_id, p_school_id, btrim(p_session_name));
  insert into public.school_profile (school_id) values (p_school_id);
  insert into public.profiles (id, school_id, session_id, role, name, email)
  values (p_principal_id, p_school_id, p_session_id, 'PRINCIPAL', btrim(p_principal_name), identity_email);
  insert into public.audit_logs (school_id, session_id, actor_id, action, table_name, record_id)
  values (p_school_id, p_session_id, null, 'OPERATOR_PROVISIONED_SCHOOL', 'schools', p_school_id);
  return result;
end;
$$;

revoke all on function public.provision_school(text,text,text,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.provision_school(text,text,text,text,uuid,text,text) to service_role;
commit;
