-- Application conflicts must return HTTP 409 without serialization retry.
-- Supabase KB: high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b
-- Changes only six explicit stale-object/version SQLSTATE literals in four current
-- functions. Keeps signatures, validations, RLS, ownership, grants and all rows.
-- Genuine PostgreSQL serialization failures are unaffected.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';

-- erp_private.admission_lock(a profiles, p_id uuid, p_expected integer)
CREATE OR REPLACE FUNCTION erp_private.admission_lock(a profiles, p_id uuid, p_expected integer)
 RETURNS admission_applications
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare app public.admission_applications;
begin
 select * into app from public.admission_applications
  where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Application not found' using errcode='P0002'; end if;
 if p_expected is distinct from app.version then
  raise exception 'This application was changed by someone else. Reload and try again.' using errcode='PT409'; end if;
 return app;
end $function$;

-- public.assign_student_transport(p_student text, p_route text, p_expected_route text, p_reason text)
CREATE OR REPLACE FUNCTION public.assign_student_transport(p_student text, p_route text, p_expected_route text, p_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor public.profiles;
 previous text;
 route_row public.transport_routes;
 seats integer;
 reason text;
begin
 actor:=erp_private.admissions_actor();
 if erp_private.aal2() is distinct from true then
  raise exception 'Two-step verification required for transport allocation' using errcode='42501';
 end if;
 reason:=erp_private.need_reason(p_reason,'change a transport allocation');
 perform 1 from public.students where id=p_student and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found then raise exception 'Student is outside the current school and session' using errcode='42501'; end if;
 select route_id into previous from public.transport_allocations
  where school_id=actor.school_id and session_id=actor.session_id and student_id=p_student;
 if previous is not distinct from p_route then return previous; end if;
 if p_expected_route is distinct from previous then
  raise exception 'Transport allocation changed. Refresh before retrying.' using errcode='PT409';
 end if;
 -- A single, deterministic route lock order makes simultaneous moves safe.
 perform 1 from public.transport_routes where school_id=actor.school_id and session_id=actor.session_id
  and id in (previous,p_route) order by id for update;
 if p_route is not null then
  select * into route_row from public.transport_routes where id=p_route and school_id=actor.school_id and session_id=actor.session_id;
  if not found then raise exception 'Route is outside the current school and session' using errcode='42501'; end if;
  seats:=coalesce((route_row.payload->>'assignedStudents')::integer,0);
  if seats>=coalesce((route_row.payload->>'totalCapacity')::integer,0) then
   raise exception 'The route has no available seats' using errcode='23514';
  end if;
  insert into public.transport_allocations(school_id,session_id,student_id,route_id,assigned_by)
   values(actor.school_id,actor.session_id,p_student,p_route,actor.id)
  on conflict(school_id,session_id,student_id) do update set
   route_id=excluded.route_id,assigned_at=now(),assigned_by=excluded.assigned_by;
  update public.transport_routes set payload=jsonb_set(payload,'{assignedStudents}',to_jsonb(seats+1))
   where id=p_route;
 else
  delete from public.transport_allocations where school_id=actor.school_id and session_id=actor.session_id and student_id=p_student;
 end if;
 if previous is not null then
  update public.transport_routes set payload=jsonb_set(payload,'{assignedStudents}',
   to_jsonb(greatest(0,coalesce((payload->>'assignedStudents')::integer,0)-1))) where id=previous;
 end if;
 perform erp_private.revise(actor,'transport_allocations',p_student,
  case when previous is null then 'CREATE' when p_route is null then 'DELETE' else 'UPDATE' end,
  case when previous is not null then jsonb_build_object('route_id',previous) else null end,
  case when p_route is not null then jsonb_build_object('route_id',p_route) else null end,reason);
 return p_route;
end $function$;

-- public.confirm_document_inspection(p_file uuid, p_actor uuid, p_object uuid, p_updated_at timestamp with time zone, p_sha256 text)
CREATE OR REPLACE FUNCTION public.confirm_document_inspection(p_file uuid, p_actor uuid, p_object uuid, p_updated_at timestamp with time zone, p_sha256 text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare file public.file_metadata; object storage.objects;
begin
 if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'Invalid document digest' using errcode='23514'; end if;
 select f.* into file from public.file_metadata f join public.profiles p on p.id=p_actor and p.id=f.owner_id
  and p.school_id=f.school_id and p.session_id=f.session_id where f.id=p_file for update of f;
 if not found then raise exception 'Owned school document unavailable' using errcode='42501'; end if;
 select * into object from storage.objects where bucket_id='erp-documents' and name=file.object_path for update;
 if not found or object.id is distinct from p_object or object.updated_at is distinct from p_updated_at or p_updated_at is null then
  raise exception 'Stored object changed during inspection' using errcode='PT409'; end if;
 update public.file_metadata set content_object_id=object.id,content_object_updated_at=object.updated_at,
  content_sha256=p_sha256,inspected_at=now() where id=file.id;
 return jsonb_build_object('validated',true);
end $function$;

-- public.publish_result_batch(p_scope text, p_expected_scope_version integer, p_expected_marks jsonb)
CREATE OR REPLACE FUNCTION public.publish_result_batch(p_scope text, p_expected_scope_version integer, p_expected_marks jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor public.profiles; scope public.result_publication_scopes; exam public.exams;
 roster text[]; subjects text[]; required_subject text; pupil text; expected integer; request jsonb; mark public.marks;
begin
 select * into actor from public.profiles where id=auth.uid();
 if actor.id is null or actor.role not in ('PRINCIPAL','ADMIN') then raise exception 'Leadership publication access required' using errcode='42501'; end if;
 select * into scope from public.result_publication_scopes where id=p_scope and school_id=actor.school_id and session_id=actor.session_id for update;
 if not found then raise exception 'Configure an authorized exam publication scope first' using errcode='42501'; end if;
 if p_expected_scope_version is null or jsonb_typeof(p_expected_marks) is distinct from 'array'
  or jsonb_array_length(p_expected_marks)<>cardinality(scope.required_subjects)*cardinality(scope.eligible_student_ids)
  or exists(select 1 from jsonb_array_elements(p_expected_marks) x where jsonb_typeof(x->'id') is distinct from 'string'
    or coalesce(x->>'version','') !~ '^[1-9][0-9]{0,8}$')
  or (select count(distinct x->>'id') from jsonb_array_elements(p_expected_marks) x)<>jsonb_array_length(p_expected_marks) then
  raise exception 'Complete observed mark identities and versions are required' using errcode='23514'; end if;
 select jsonb_agg(x order by x->>'id') into request from jsonb_array_elements(p_expected_marks) x;
 if scope.published_at is not null and p_expected_scope_version=scope.version-1 and request=scope.publication_request then
  return jsonb_build_object('scope_id',scope.id,'version',scope.version,'published',true,'mark_count',jsonb_array_length(request)); end if;
 if p_expected_scope_version<>scope.version then raise exception 'Publication scope changed; reload the batch' using errcode='PT409'; end if;
 perform pg_advisory_xact_lock(hashtextextended('class-roster:'||scope.section_id,0));
 select array_agg(id order by id) into roster from public.students where school_id=actor.school_id and session_id=actor.session_id
  and section_id=scope.section_id and coalesce(payload->>'status','ACTIVE')<>'ARCHIVED';
 if roster is distinct from (select array_agg(x order by x) from unnest(scope.eligible_student_ids) x)
  or cardinality(roster)<>(select count(distinct x) from unnest(scope.eligible_student_ids) x) then
  raise exception 'Eligible roster changed; operator review and a new scope version are required' using errcode='PT409'; end if;
 select * into exam from public.exams where id=scope.exam_id for share;
 if exam.payload->>'term' is distinct from scope.term or jsonb_typeof(exam.payload->'subjects') is distinct from 'array'
  or jsonb_array_length(exam.payload->'subjects')=0 then raise exception 'Exam subject policy is not configured' using errcode='23514'; end if;
 select array_agg(x->>'subjectName' order by x->>'subjectName') into subjects from jsonb_array_elements(exam.payload->'subjects') x;
 if subjects is distinct from (select array_agg(x order by x) from unnest(scope.required_subjects) x)
  or cardinality(subjects)<>(select count(distinct lower(btrim(x))) from unnest(subjects) x)
  or exists(select 1 from unnest(subjects) x where not exists(select 1 from public.subjects s
   where s.school_id=actor.school_id and s.session_id=actor.session_id and s.name=x))
  or exists(select 1 from jsonb_array_elements(exam.payload->'subjects') x where coalesce(x->>'maxMarks','') !~ '^[1-9][0-9]{0,3}$') then
  raise exception 'Required subjects and valid exam maxima must be configured independently of marks' using errcode='23514'; end if;
 foreach pupil in array roster loop
  perform pg_advisory_xact_lock(hashtextextended(pupil||':'||scope.session_id||':'||scope.term,0));
 end loop;
 -- The roster/required-subject cross product, not the existing marks, defines completeness.
 foreach pupil in array roster loop
  foreach required_subject in array subjects loop
   select * into mark from public.marks where school_id=scope.school_id and session_id=scope.session_id
    and section_id=scope.section_id and student_id=pupil and term=scope.term and marks.subject=required_subject for update;
   if not found then raise exception 'Required mark missing; zero is valid but missing/absence/exemption needs defined school policy' using errcode='23514'; end if;
   select (x->>'version')::integer into expected from jsonb_array_elements(request) x where x->>'id'=mark.id;
   if expected is null or expected<>mark.version then raise exception 'Mark changed; reload every observed version before publishing' using errcode='PT409'; end if;
   if mark.maximum<>(select (x->>'maxMarks')::integer from jsonb_array_elements(exam.payload->'subjects') x where x->>'subjectName'=required_subject)
    or mark.obtained<0 or mark.obtained>mark.maximum then raise exception 'Mark does not match exam scoring policy' using errcode='23514'; end if;
   if coalesce(mark.payload->>'assessmentStatus','SCORED')<>'SCORED' then
    raise exception 'Absence/exemption publication policy is undefined; no result was published' using errcode='23514'; end if;
   if not mark.published and mark.review_state<>'SUBMITTED' then raise exception 'Every required mark must be submitted for review' using errcode='23514'; end if;
  end loop;
 end loop;
 if scope.published_at is null then
  update public.marks m set published=true,version=m.version+1 where m.school_id=scope.school_id and m.session_id=scope.session_id
   and m.section_id=scope.section_id and m.term=scope.term and m.student_id=any(roster) and m.subject=any(subjects) and not m.published;
  update public.result_publication_scopes set published_at=now(),published_by=actor.id,publication_request=request,version=version+1
   where id=scope.id returning * into scope;
 end if;
 return jsonb_build_object('scope_id',scope.id,'version',scope.version,'published',true,'mark_count',jsonb_array_length(request));
end $function$;

notify pgrst,'reload schema';
commit;
