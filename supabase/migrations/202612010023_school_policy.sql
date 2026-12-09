begin;
-- School policy editor backend (migration 23).
--
-- Admissions behaviour that differs between schools (photo requirement,
-- domicile handling, section capacity, admission number prefix) is stored in
-- school_profile.payload.policy. This RPC is the validated write path: it
-- checks every key and value, keeps the rest of the profile payload intact,
-- and relies on the existing audit_school_profile trigger for the audit row.
-- Defaults when a key is absent: photoRequired false, domicileMode OPTIONAL,
-- capacityMode WARN, sectionCapacity 0 (unlimited), admissionPrefix 'ADM'.

create function public.save_school_policy(p_policy jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; k text; v text; clean jsonb:='{}'::jsonb; cur jsonb; merged jsonb;
begin
 a:=erp_private.admissions_actor();
 if jsonb_typeof(p_policy) is distinct from 'object' then raise exception 'Policy must be an object' using errcode='23514'; end if;
 perform erp_private.check_keys(p_policy, array['photoRequired','domicileMode','capacityMode','sectionCapacity','admissionPrefix'], 'policy');
 if p_policy ? 'photoRequired' then
  if jsonb_typeof(p_policy->'photoRequired')<>'boolean' then raise exception 'photoRequired must be true or false' using errcode='23514'; end if;
  clean:=clean||jsonb_build_object('photoRequired',p_policy->'photoRequired');
 end if;
 if p_policy ? 'domicileMode' then
  v:=upper(coalesce(p_policy->>'domicileMode',''));
  if v not in ('OFF','OPTIONAL','REQUIRED') then raise exception 'domicileMode must be OFF, OPTIONAL or REQUIRED' using errcode='23514'; end if;
  clean:=clean||jsonb_build_object('domicileMode',v);
 end if;
 if p_policy ? 'capacityMode' then
  v:=upper(coalesce(p_policy->>'capacityMode',''));
  if v not in ('OFF','WARN','ENFORCE') then raise exception 'capacityMode must be OFF, WARN or ENFORCE' using errcode='23514'; end if;
  clean:=clean||jsonb_build_object('capacityMode',v);
 end if;
 if p_policy ? 'sectionCapacity' then
  v:=coalesce(p_policy->>'sectionCapacity','');
  if jsonb_typeof(p_policy->'sectionCapacity')<>'number' or v !~ '^[0-9]{1,3}$' then
   raise exception 'sectionCapacity must be a whole number from 0 to 999' using errcode='23514'; end if;
  clean:=clean||jsonb_build_object('sectionCapacity',v::int);
 end if;
 if p_policy ? 'admissionPrefix' then
  v:=btrim(coalesce(p_policy->>'admissionPrefix',''));
  if v !~ '^[A-Za-z0-9-]{1,12}$' then raise exception 'admissionPrefix must be 1 to 12 letters, digits or hyphens' using errcode='23514'; end if;
  clean:=clean||jsonb_build_object('admissionPrefix',v);
 end if;

 select coalesce(payload,'{}'::jsonb) into cur from public.school_profile where school_id=a.school_id;
 if not found then cur:='{}'::jsonb; end if;
 merged:=jsonb_set(cur,'{policy}',coalesce(cur->'policy','{}'::jsonb)||clean,true);
 insert into public.school_profile(school_id,payload) values (a.school_id,merged)
 on conflict (school_id) do update set payload=excluded.payload;
 return erp_private.admission_policy(a.school_id);
end $$;

revoke all on function public.save_school_policy(jsonb) from public, anon;
grant execute on function public.save_school_policy(jsonb) to authenticated;
-- Rollback: drop function public.save_school_policy(jsonb);
commit;
