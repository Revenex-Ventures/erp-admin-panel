-- Migration 49: Authorized exam & result publication scope configuration RPC.
-- Enables Principal/Admin to configure exams and result_publication_scopes rows
-- through the ERP UI without manual SQL, matching every invariant enforced by
-- public.publish_result_batch (migration 202610300022).
-- Rollback: revoke/drop public.configure_result_publication_scope (preserves existing scopes & exams).

begin;

create or replace function public.configure_result_publication_scope(
  p_section_id text,
  p_term text,
  p_exam_name text,
  p_subjects jsonb,
  p_reason text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.profiles;
  sec public.sections;
  cls public.classes;
  clean_term text;
  clean_name text;
  clean_reason text;
  roster text[];
  subj_names text[];
  subj_norm jsonb := '[]'::jsonb;
  el jsonb;
  s_name text;
  s_max int;
  existing_scope public.result_publication_scopes;
  exam_id text;
  scope_id text;
  exam_payload jsonb;
  result_scope public.result_publication_scopes;
begin
  a := erp_private.admissions_actor();
  clean_term := btrim(coalesce(p_term, ''));
  clean_name := btrim(coalesce(p_exam_name, ''));
  clean_reason := left(btrim(coalesce(p_reason, '')), 500);

  if length(clean_term) not between 1 and 80 then
    raise exception 'Term / assessment name must be 1 to 80 characters' using errcode = '23514';
  end if;
  if length(clean_name) not between 1 and 120 then
    raise exception 'Exam name must be 1 to 120 characters' using errcode = '23514';
  end if;
  if jsonb_typeof(p_subjects) is distinct from 'array' or jsonb_array_length(p_subjects) not between 1 and 100 then
    raise exception 'Provide 1 to 100 required subjects' using errcode = '23514';
  end if;

  select * into sec from public.sections
  where id = p_section_id and school_id = a.school_id and session_id = a.session_id;
  if not found then
    raise exception 'Section not found in current school session' using errcode = 'P0002';
  end if;
  select * into cls from public.classes
  where id = sec.class_id and school_id = a.school_id and session_id = a.session_id;

  -- Validate every subject against public.subjects and positive maxMarks.
  for el in select value from jsonb_array_elements(p_subjects) loop
    if jsonb_typeof(el) is distinct from 'object' then
      raise exception 'Each subject entry must be an object' using errcode = '23514';
    end if;
    s_name := btrim(coalesce(el->>'subjectName', ''));
    if s_name = '' or not exists (
      select 1 from public.subjects sub
      where sub.school_id = a.school_id and sub.session_id = a.session_id and sub.name = s_name
    ) then
      raise exception 'Subject "%" is not configured for this school session', s_name using errcode = '23514';
    end if;
    if coalesce(el->>'maxMarks', '') !~ '^[1-9][0-9]{0,3}$' then
      raise exception 'Maximum marks for "%" must be a whole number between 1 and 9999', s_name using errcode = '23514';
    end if;
    s_max := (el->>'maxMarks')::int;
    subj_norm := subj_norm || jsonb_build_array(jsonb_build_object('subjectName', s_name, 'maxMarks', s_max));
  end loop;

  select array_agg(x->>'subjectName' order by x->>'subjectName') into subj_names
  from jsonb_array_elements(subj_norm) x;
  if cardinality(subj_names) <> (select count(distinct lower(btrim(x))) from unnest(subj_names) x) then
    raise exception 'Duplicate subjects are not allowed in the same scope' using errcode = '23514';
  end if;

  -- Serialize against concurrent roster changes.
  perform pg_advisory_xact_lock(hashtextextended('class-roster:' || p_section_id, 0));
  select array_agg(id order by id) into roster
  from public.students
  where school_id = a.school_id and session_id = a.session_id
    and section_id = p_section_id and coalesce(payload->>'status', 'ACTIVE') <> 'ARCHIVED';
  if roster is null or cardinality(roster) = 0 then
    raise exception 'No active students found in this section' using errcode = '23514';
  end if;
  if cardinality(subj_names) * cardinality(roster) > 10000 then
    raise exception 'Scope exceeds maximum batch size (10,000 marks)' using errcode = '23514';
  end if;

  select * into existing_scope
  from public.result_publication_scopes
  where school_id = a.school_id and session_id = a.session_id
    and section_id = p_section_id and term = clean_term
  for update;

  if found then
    if existing_scope.published_at is not null then
      raise exception 'Published scope cannot be modified' using errcode = '23514';
    end if;
    exam_id := existing_scope.exam_id;
    scope_id := existing_scope.id;
  else
    exam_id := 'exam_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    scope_id := 'rps_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  end if;

  exam_payload := jsonb_build_object(
    'id', exam_id,
    'schoolId', a.school_id,
    'sessionId', a.session_id,
    'title', clean_name,
    'term', clean_term,
    'classGrade', coalesce(cls.grade, ''),
    'division', coalesce(sec.division, ''),
    'subjects', subj_norm
  );

  insert into public.exams (id, school_id, session_id, section_id, payload)
  values (exam_id, a.school_id, a.session_id, p_section_id, exam_payload)
  on conflict (id) do update set payload = excluded.payload;

  if existing_scope.id is not null then
    update public.result_publication_scopes
    set required_subjects = subj_names,
        eligible_student_ids = roster
    where id = scope_id
    returning * into result_scope;
    perform erp_private.revise(a, 'result_publication_scopes', scope_id, 'UPDATE', to_jsonb(existing_scope), to_jsonb(result_scope), clean_reason);
  else
    insert into public.result_publication_scopes (
      id, school_id, session_id, section_id, exam_id, term, required_subjects, eligible_student_ids
    ) values (
      scope_id, a.school_id, a.session_id, p_section_id, exam_id, clean_term, subj_names, roster
    ) returning * into result_scope;
    perform erp_private.revise(a, 'result_publication_scopes', scope_id, 'CREATE', null, to_jsonb(result_scope), clean_reason);
  end if;

  return jsonb_build_object(
    'scope_id', result_scope.id,
    'exam_id', result_scope.exam_id,
    'section_id', result_scope.section_id,
    'term', result_scope.term,
    'version', result_scope.version,
    'required_subjects', result_scope.required_subjects,
    'eligible_student_count', cardinality(result_scope.eligible_student_ids)
  );
end $$;

revoke all on function public.configure_result_publication_scope(text, text, text, jsonb, text) from public, anon;
grant execute on function public.configure_result_publication_scope(text, text, text, jsonb, text) to authenticated;

commit;
