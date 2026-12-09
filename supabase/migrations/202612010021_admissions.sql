begin;
-- Admissions workflow (migration 21, ADR-2 and ADR-3).
--
-- Applications are their own records, separate from public.students. An
-- application moves DRAFT -> SUBMITTED -> UNDER_REVIEW/WAITLISTED ->
-- APPROVED -> (section allocated) -> ENROLLED. ENROLLED is reached only
-- through finalize_admission, which runs in one transaction and enrolls the
-- student through the existing Android contract public.enroll_student().
--
-- Access: PRINCIPAL and ADMIN of the application's school and session only,
-- active profiles only. Clients can read the tables (RLS) but cannot write
-- them; every change goes through the RPCs below.
--
-- Policy defaults (docs/POLICY_DECISIONS.md), overridable in
-- school_profile.payload.policy: domicileMode 'OPTIONAL', photoRequired false,
-- capacityMode 'WARN' (never blocks), sectionCapacity 0 (unlimited),
-- admissionPrefix 'ADM'.
--
-- Additive only: new tables, new erp_private helpers, new public RPCs.
-- Rollback notes at the bottom.

-- ---------------------------------------------------------------- tables
create table public.admission_applications (
 id uuid primary key default gen_random_uuid(),
 school_id text not null,
 session_id text not null,
 status text not null default 'DRAFT'
  check (status in ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','WAITLISTED','ENROLLED')),
 requested_class_id text,
 allocated_section_id text,
 student_id text references public.students(id) on delete set null,
 applicant jsonb not null default '{}' check (jsonb_typeof(applicant)='object'),
 guardians jsonb not null default '[]' check (jsonb_typeof(guardians)='array'),
 previous_school jsonb not null default '{}' check (jsonb_typeof(previous_school)='object'),
 domicile jsonb not null default '{}' check (jsonb_typeof(domicile)='object'),
 remarks text not null default '' check (char_length(remarks)<=1000),
 verification_remark text not null default '' check (char_length(verification_remark)<=1000),
 admission_number text,
 version integer not null default 1,
 created_by uuid not null,
 reviewed_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 submitted_at timestamptz,
 reviewed_at timestamptz,
 foreign key (school_id, session_id) references public.academic_sessions(school_id, id),
 foreign key (school_id, session_id, requested_class_id) references public.classes(school_id, session_id, id),
 foreign key (school_id, session_id, allocated_section_id) references public.sections(school_id, session_id, id),
 unique (school_id, session_id, id),
 check (status <> 'ENROLLED' or (admission_number is not null and student_id is not null))
);
create unique index admission_applications_number
 on public.admission_applications (school_id, session_id, lower(admission_number)) where admission_number is not null;
create unique index admission_applications_student
 on public.admission_applications (student_id) where student_id is not null;
create index admission_applications_status
 on public.admission_applications (school_id, session_id, status);
create index admission_applications_recent
 on public.admission_applications (school_id, session_id, created_at desc);

create table public.admission_documents (
 id uuid primary key default gen_random_uuid(),
 school_id text not null,
 session_id text not null,
 application_id uuid not null,
 file_id uuid not null,
 category text not null
  check (category in ('PHOTO','BIRTH_CERTIFICATE','TRANSFER_CERTIFICATE','PREVIOUS_MARKSHEET','ADDRESS_PROOF','ID_PROOF','OTHER')),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 foreign key (school_id, session_id, application_id) references public.admission_applications(school_id, session_id, id) on delete cascade,
 foreign key (school_id, session_id, file_id) references public.file_metadata(school_id, session_id, id),
 unique (application_id, file_id)
);
create index admission_documents_application on public.admission_documents (application_id);

create table public.admission_status_events (
 id bigint generated always as identity primary key,
 school_id text not null,
 session_id text not null,
 application_id uuid not null,
 from_status text,
 to_status text not null,
 actor_id uuid not null,
 remark text not null default '',
 created_at timestamptz not null default now(),
 foreign key (school_id, session_id, application_id) references public.admission_applications(school_id, session_id, id) on delete cascade
);
create index admission_status_events_application on public.admission_status_events (application_id, id);

create table public.admission_counters (
 school_id text not null,
 session_id text not null,
 last_no integer not null default 0 check (last_no >= 0),
 primary key (school_id, session_id),
 foreign key (school_id, session_id) references public.academic_sessions(school_id, id)
);

-- --------------------------------------------------------------- security
alter table public.admission_applications enable row level security;
alter table public.admission_documents enable row level security;
alter table public.admission_status_events enable row level security;
alter table public.admission_counters enable row level security;
revoke all on public.admission_applications, public.admission_documents,
 public.admission_status_events, public.admission_counters from anon, authenticated;

create policy admission_applications_read on public.admission_applications for select to authenticated
 using (erp_private.context_ok(school_id, session_id) and erp_private.staff());
create policy admission_documents_read on public.admission_documents for select to authenticated
 using (erp_private.context_ok(school_id, session_id) and erp_private.staff());
create policy admission_status_events_read on public.admission_status_events for select to authenticated
 using (erp_private.context_ok(school_id, session_id) and erp_private.staff());
-- admission_counters: no policy, no grant. Only the finalize RPC touches it.
grant select on public.admission_applications, public.admission_documents, public.admission_status_events to authenticated;
grant select on public.admission_applications, public.admission_documents,
 public.admission_status_events, public.admission_counters to service_role;

drop trigger if exists audit_admission_applications on public.admission_applications;
create trigger audit_admission_applications after insert or update or delete on public.admission_applications
 for each row execute function erp_private.capture_change_full();
drop trigger if exists audit_admission_documents on public.admission_documents;
create trigger audit_admission_documents after insert or update or delete on public.admission_documents
 for each row execute function erp_private.capture_change_full();

-- ---------------------------------------------------------------- helpers
-- Active PRINCIPAL/ADMIN profile of the caller, or 42501.
create function erp_private.admissions_actor() returns public.profiles
language plpgsql security definer set search_path='' as $$
declare a public.profiles;
begin
 select * into a from public.profiles where id=auth.uid();
 if not found or a.deactivated_at is not null or a.role not in ('PRINCIPAL','ADMIN') then
  raise exception 'Admissions access denied' using errcode='42501'; end if;
 return a;
end $$;

create function erp_private.check_keys(p jsonb, allowed text[], label text) returns void
language plpgsql immutable set search_path='' as $$
declare k text;
begin
 if jsonb_typeof(p) is distinct from 'object' then
  raise exception '% must be an object', label using errcode='23514'; end if;
 for k in select jsonb_object_keys(p) loop
  if k <> all(allowed) then raise exception 'Unknown field "%" in %', k, label using errcode='23514'; end if;
 end loop;
end $$;

create function erp_private.admission_text(p jsonb, k text, maxlen integer, req boolean default false) returns text
language plpgsql immutable set search_path='' as $$
declare v text;
begin
 if p->k is null or jsonb_typeof(p->k)='null' then v:='';
 elsif jsonb_typeof(p->k)<>'string' then raise exception '% must be text', k using errcode='23514';
 else v:=btrim(p->>k); end if;
 if length(v)>maxlen then raise exception '% is too long (max % characters)', k, maxlen using errcode='23514'; end if;
 if req and v='' then raise exception '% is required', k using errcode='23514'; end if;
 return v;
end $$;

-- School policy with defaults; never trusts malformed values.
create function erp_private.admission_policy(p_school text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare pol jsonb; cap text; prefix text; dm text; cm text;
begin
 select coalesce(payload->'policy','{}'::jsonb) into pol from public.school_profile where school_id=p_school;
 if pol is null or jsonb_typeof(pol)<>'object' then pol:='{}'::jsonb; end if;
 dm:=upper(coalesce(pol->>'domicileMode','OPTIONAL'));
 if dm not in ('OFF','OPTIONAL','REQUIRED') then dm:='OPTIONAL'; end if;
 cm:=upper(coalesce(pol->>'capacityMode','WARN'));
 if cm not in ('OFF','WARN','ENFORCE') then cm:='WARN'; end if;
 cap:=coalesce(pol->>'sectionCapacity','0');
 prefix:=coalesce(pol->>'admissionPrefix','ADM');
 if prefix !~ '^[A-Za-z0-9-]{1,12}$' then prefix:='ADM'; end if;
 return jsonb_build_object(
  'domicileMode',dm,
  'photoRequired',coalesce(pol->>'photoRequired','false')='true',
  'capacityMode',cm,
  'sectionCapacity',case when cap ~ '^[0-9]{1,4}$' then cap::int else 0 end,
  'admissionPrefix',prefix);
end $$;

-- Validates and normalizes the client payload. Only keys that are present are
-- returned, so the same function serves create and (partial) update.
create function erp_private.clean_admission(a public.profiles, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare out jsonb:='{}'::jsonb; app jsonb; el jsonb; c jsonb; v text; rel text; d date; n integer;
 cleang jsonb:='[]'::jsonb; ps jsonb; dm jsonb; cls text;
begin
 if jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid application' using errcode='23514'; end if;
 if octet_length(p::text)>65536 then raise exception 'Application is too large' using errcode='23514'; end if;
 perform erp_private.check_keys(p, array['applicant','guardians','previous_school','domicile','requested_class_id','remarks'], 'application');

 if p ? 'applicant' then
  app:=p->'applicant';
  perform erp_private.check_keys(app, array['name','dob','gender','bloodGroup','address'], 'applicant');
  v:=erp_private.admission_text(app,'name',120,true);
  if length(v)<3 then raise exception 'Applicant name must be at least 3 characters' using errcode='23514'; end if;
  c:=jsonb_build_object('name',v);
  v:=erp_private.admission_text(app,'dob',10);
  if v<>'' then
   if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Date of birth must be YYYY-MM-DD' using errcode='23514'; end if;
   begin d:=v::date; exception when others then
    raise exception 'Date of birth is not a real date' using errcode='23514'; end;
   if d>current_date or d<current_date-interval '40 years' then
    raise exception 'Date of birth is outside the accepted range' using errcode='23514'; end if;
  end if;
  c:=c||jsonb_build_object('dob',v);
  v:=erp_private.admission_text(app,'gender',12);
  if v not in ('','Male','Female','Other','Unspecified') then raise exception 'Invalid gender' using errcode='23514'; end if;
  c:=c||jsonb_build_object('gender',v,'bloodGroup',erp_private.admission_text(app,'bloodGroup',10),
   'address',erp_private.admission_text(app,'address',500));
  out:=out||jsonb_build_object('applicant',c);
 end if;

 if p ? 'guardians' then
  if jsonb_typeof(p->'guardians')<>'array' or jsonb_array_length(p->'guardians')>5 then
   raise exception 'Guardians must be a list of at most 5' using errcode='23514'; end if;
  for el in select value from jsonb_array_elements(p->'guardians') loop
   perform erp_private.check_keys(el, array['relation','name','phone','email','occupation'], 'guardian');
   rel:=erp_private.admission_text(el,'relation',20,true);
   if rel not in ('Father','Mother','Guardian') then raise exception 'Guardian relation must be Father, Mother or Guardian' using errcode='23514'; end if;
   v:=erp_private.admission_text(el,'name',120,true);
   if length(v)<2 then raise exception 'Guardian name is too short' using errcode='23514'; end if;
   c:=jsonb_build_object('relation',rel,'name',v);
   v:=erp_private.admission_text(el,'phone',20,true);
   if v !~ '^[+0-9][0-9 ()-]{5,19}$' then raise exception 'Guardian phone number is not valid' using errcode='23514'; end if;
   c:=c||jsonb_build_object('phone',v);
   v:=erp_private.admission_text(el,'email',160);
   if v<>'' and v !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Guardian email is not valid' using errcode='23514'; end if;
   c:=c||jsonb_build_object('email',v,'occupation',erp_private.admission_text(el,'occupation',120));
   cleang:=cleang||jsonb_build_array(c);
  end loop;
  out:=out||jsonb_build_object('guardians',cleang);
 end if;

 if p ? 'previous_school' then
  ps:=p->'previous_school';
  perform erp_private.check_keys(ps, array['name','lastClass','board','tcNumber','year'], 'previous_school');
  out:=out||jsonb_build_object('previous_school',jsonb_build_object(
   'name',erp_private.admission_text(ps,'name',120),'lastClass',erp_private.admission_text(ps,'lastClass',40),
   'board',erp_private.admission_text(ps,'board',60),'tcNumber',erp_private.admission_text(ps,'tcNumber',60),
   'year',erp_private.admission_text(ps,'year',9)));
 end if;

 if p ? 'domicile' then
  dm:=p->'domicile';
  perform erp_private.check_keys(dm, array['state','district','proofType'], 'domicile');
  out:=out||jsonb_build_object('domicile',jsonb_build_object(
   'state',erp_private.admission_text(dm,'state',80),'district',erp_private.admission_text(dm,'district',80),
   'proofType',erp_private.admission_text(dm,'proofType',80)));
 end if;

 if p ? 'requested_class_id' then
  if jsonb_typeof(p->'requested_class_id')='null' then
   out:=out||jsonb_build_object('requested_class_id',null);
  else
   v:=erp_private.admission_text(p,'requested_class_id',120,true);
   select id into cls from public.classes where id=v and school_id=a.school_id and session_id=a.session_id;
   if not found then raise exception 'Requested class is not in this school and session' using errcode='23514'; end if;
   out:=out||jsonb_build_object('requested_class_id',cls);
  end if;
 end if;

 if p ? 'remarks' then out:=out||jsonb_build_object('remarks',erp_private.admission_text(p,'remarks',1000)); end if;
 return out;
end $$;

create function erp_private.admission_event(app public.admission_applications, from_s text, to_s text, actor uuid, note text)
returns void language sql security definer set search_path='' as $$
 insert into public.admission_status_events(school_id,session_id,application_id,from_status,to_status,actor_id,remark)
 values (app.school_id, app.session_id, app.id, from_s, to_s, actor, coalesce(note,''));
$$;

-- Locks the application row and applies the optimistic version check.
create function erp_private.admission_lock(a public.profiles, p_id uuid, p_expected integer)
returns public.admission_applications language plpgsql security definer set search_path='' as $$
declare app public.admission_applications;
begin
 select * into app from public.admission_applications
  where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Application not found' using errcode='P0002'; end if;
 if p_expected is distinct from app.version then
  raise exception 'This application was changed by someone else. Reload and try again.' using errcode='40001'; end if;
 return app;
end $$;

create function erp_private.allocate_section(a public.profiles, app public.admission_applications, p_section text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sec public.sections; pol jsonb; occupancy integer; cap integer; mode text; over boolean;
begin
 select * into sec from public.sections where id=p_section and school_id=a.school_id and session_id=a.session_id;
 if not found then raise exception 'Section is not in this school and session' using errcode='23514'; end if;
 if app.requested_class_id is not null and sec.class_id<>app.requested_class_id then
  raise exception 'Section belongs to a different class than the one requested' using errcode='23514'; end if;
 pol:=erp_private.admission_policy(a.school_id);
 cap:=(pol->>'sectionCapacity')::int; mode:=pol->>'capacityMode';
 select (select count(*) from public.students s where s.school_id=a.school_id and s.session_id=a.session_id and s.section_id=sec.id
          and coalesce(s.payload->>'status','ACTIVE')<>'ARCHIVED')
      + (select count(*) from public.admission_applications x where x.school_id=a.school_id and x.session_id=a.session_id
          and x.allocated_section_id=sec.id and x.status='APPROVED' and x.id<>app.id)
  into occupancy;
 over:=mode<>'OFF' and cap>0 and occupancy>=cap;
 if over and mode='ENFORCE' then raise exception 'Section is full (% of % places taken)', occupancy, cap using errcode='23514'; end if;
 update public.admission_applications set allocated_section_id=sec.id where id=app.id;
 return jsonb_build_object('section_id',sec.id,'occupancy',occupancy,'capacity',cap,'capacityMode',mode,'overCapacity',over);
end $$;

revoke all on function erp_private.admissions_actor(), erp_private.check_keys(jsonb,text[],text),
 erp_private.admission_text(jsonb,text,integer,boolean), erp_private.admission_policy(text),
 erp_private.clean_admission(public.profiles,jsonb),
 erp_private.admission_event(public.admission_applications,text,text,uuid,text),
 erp_private.admission_lock(public.profiles,uuid,integer),
 erp_private.allocate_section(public.profiles,public.admission_applications,text)
 from public, anon, authenticated;

-- -------------------------------------------------------------------- RPCs
create function public.create_admission_application(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; c jsonb; app public.admission_applications;
begin
 a:=erp_private.admissions_actor();
 c:=erp_private.clean_admission(a,p_payload);
 if not c ? 'applicant' then raise exception 'Applicant details are required' using errcode='23514'; end if;
 insert into public.admission_applications(school_id,session_id,requested_class_id,applicant,guardians,previous_school,domicile,remarks,created_by)
 values (a.school_id,a.session_id,c->>'requested_class_id',c->'applicant',coalesce(c->'guardians','[]'),
  coalesce(c->'previous_school','{}'),coalesce(c->'domicile','{}'),coalesce(c->>'remarks',''),a.id)
 returning * into app;
 perform erp_private.admission_event(app,null,'DRAFT',a.id,'Application created');
 return to_jsonb(app);
end $$;

create function public.update_admission_application(p_id uuid, p_payload jsonb, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; c jsonb; app public.admission_applications;
begin
 a:=erp_private.admissions_actor();
 app:=erp_private.admission_lock(a,p_id,p_expected_version);
 if app.status not in ('DRAFT','SUBMITTED') then
  raise exception 'Only draft or submitted applications can be edited' using errcode='23514'; end if;
 c:=erp_private.clean_admission(a,p_payload);
 update public.admission_applications set
  applicant=coalesce(c->'applicant',applicant),
  guardians=coalesce(c->'guardians',guardians),
  previous_school=coalesce(c->'previous_school',previous_school),
  domicile=coalesce(c->'domicile',domicile),
  requested_class_id=case when c ? 'requested_class_id' then c->>'requested_class_id' else requested_class_id end,
  remarks=coalesce(c->>'remarks',remarks),
  version=version+1, updated_at=now()
 where id=app.id returning * into app;
 if app.status<>'DRAFT' then perform erp_private.admission_event(app,app.status,app.status,a.id,'Application edited'); end if;
 return to_jsonb(app);
end $$;

create function public.submit_admission_application(p_id uuid, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; app public.admission_applications; pol jsonb; missing text[]:='{}';
begin
 a:=erp_private.admissions_actor();
 app:=erp_private.admission_lock(a,p_id,p_expected_version);
 if app.status<>'DRAFT' then raise exception 'Only a draft can be submitted' using errcode='23514'; end if;
 pol:=erp_private.admission_policy(a.school_id);
 if coalesce(app.applicant->>'name','')='' then missing:=array_append(missing,'applicant name'); end if;
 if coalesce(app.applicant->>'dob','')='' then missing:=array_append(missing,'date of birth'); end if;
 if app.requested_class_id is null then missing:=array_append(missing,'requested class'); end if;
 if not exists(select 1 from jsonb_array_elements(app.guardians) g where coalesce(g->>'phone','')<>'' and coalesce(g->>'name','')<>'')
  then missing:=array_append(missing,'a guardian with a phone number'); end if;
 if pol->>'domicileMode'='REQUIRED' and coalesce(app.domicile->>'state','')='' then missing:=array_append(missing,'domicile state'); end if;
 if (pol->>'photoRequired')::boolean and not exists(select 1 from public.admission_documents d where d.application_id=app.id and d.category='PHOTO')
  then missing:=array_append(missing,'a photo'); end if;
 if array_length(missing,1)>0 then
  raise exception 'Cannot submit. Missing: %', array_to_string(missing,', ') using errcode='23514'; end if;
 update public.admission_applications set status='SUBMITTED', submitted_at=now(), version=version+1, updated_at=now()
  where id=app.id returning * into app;
 perform erp_private.admission_event(app,'DRAFT','SUBMITTED',a.id,'Application submitted');
 return to_jsonb(app);
end $$;

create function public.review_admission_application(p_id uuid, p_status text, p_remark text, p_section_id text, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; app public.admission_applications; before text; ok boolean; alloc jsonb; remark text;
begin
 a:=erp_private.admissions_actor();
 if p_status is null or p_status not in ('UNDER_REVIEW','APPROVED','REJECTED','WAITLISTED') then
  raise exception 'Invalid review status' using errcode='23514'; end if;
 remark:=btrim(coalesce(p_remark,''));
 if length(remark)>1000 then raise exception 'Remark is too long' using errcode='23514'; end if;
 if p_status='REJECTED' and length(remark)<3 then raise exception 'A reason is required to reject an application' using errcode='23514'; end if;
 app:=erp_private.admission_lock(a,p_id,p_expected_version);
 before:=app.status;
 ok:=(before='SUBMITTED' and p_status in ('UNDER_REVIEW','APPROVED','REJECTED','WAITLISTED'))
  or (before='UNDER_REVIEW' and p_status in ('APPROVED','REJECTED','WAITLISTED'))
  or (before='WAITLISTED' and p_status in ('UNDER_REVIEW','APPROVED','REJECTED'))
  or (before='APPROVED' and p_status in ('UNDER_REVIEW','REJECTED'));
 if not ok then raise exception 'An application that is % cannot move to %', before, p_status using errcode='23514'; end if;
 update public.admission_applications set status=p_status, verification_remark=remark, reviewed_by=a.id, reviewed_at=now(),
  allocated_section_id=case when p_status='APPROVED' then allocated_section_id else null end,
  version=version+1, updated_at=now()
 where id=app.id returning * into app;
 if p_status='APPROVED' and p_section_id is not null then alloc:=erp_private.allocate_section(a,app,p_section_id);
  select * into app from public.admission_applications where id=app.id; end if;
 perform erp_private.admission_event(app,before,p_status,a.id,remark);
 return to_jsonb(app)||jsonb_build_object('allocation',alloc);
end $$;

create function public.allocate_admission_section(p_id uuid, p_section_id text, p_expected_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; app public.admission_applications; alloc jsonb;
begin
 a:=erp_private.admissions_actor();
 app:=erp_private.admission_lock(a,p_id,p_expected_version);
 if app.status<>'APPROVED' then raise exception 'Only an approved application can be given a section' using errcode='23514'; end if;
 alloc:=erp_private.allocate_section(a,app,p_section_id);
 update public.admission_applications set version=version+1, updated_at=now() where id=app.id returning * into app;
 perform erp_private.admission_event(app,'APPROVED','APPROVED',a.id,'Section allocated: '||p_section_id);
 return to_jsonb(app)||jsonb_build_object('allocation',alloc);
end $$;

-- All-or-nothing: any failure (number, enrollment, parent link) rolls back
-- the whole call, leaving the application APPROVED and no student behind.
create function public.finalize_admission(p_id uuid, p_fee_amount bigint, p_parent_ids uuid[], p_expected_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; app public.admission_applications; pol jsonb; prefix text; n integer; num text;
 sid text; roll integer; g jsonb; pid uuid; payload jsonb; today text;
begin
 a:=erp_private.admissions_actor();
 app:=erp_private.admission_lock(a,p_id,p_expected_version);
 if app.status<>'APPROVED' then raise exception 'Only an approved application can be enrolled' using errcode='23514'; end if;
 if app.allocated_section_id is null then raise exception 'Allocate a section before enrolling' using errcode='23514'; end if;
 if p_fee_amount is null or p_fee_amount not between 0 and 1000000000 then
  raise exception 'Invalid fee amount' using errcode='23514'; end if;
 if coalesce(array_length(p_parent_ids,1),0)>5 then raise exception 'At most 5 parent accounts can be linked' using errcode='23514'; end if;

 -- Next admission number. The counter row is locked, so two concurrent
 -- finalizations serialize here and can never receive the same number.
 pol:=erp_private.admission_policy(a.school_id);
 prefix:=pol->>'admissionPrefix';
 insert into public.admission_counters(school_id,session_id,last_no) values (a.school_id,a.session_id,0) on conflict do nothing;
 select last_no into n from public.admission_counters where school_id=a.school_id and session_id=a.session_id for update;
 loop
  n:=n+1;
  num:=prefix||'-'||lpad(n::text,5,'0');
  exit when not exists(select 1 from public.students s where s.school_id=a.school_id and s.session_id=a.session_id
                        and lower(btrim(s.payload->>'admissionNumber'))=lower(num))
        and not exists(select 1 from public.admission_applications x where x.school_id=a.school_id and x.session_id=a.session_id
                        and lower(x.admission_number)=lower(num));
 end loop;
 update public.admission_counters set last_no=n where school_id=a.school_id and session_id=a.session_id;

 select coalesce(max((s.payload->>'rollNumber')::int),0)+1 into roll from public.students s
  where s.school_id=a.school_id and s.session_id=a.session_id and s.section_id=app.allocated_section_id
   and s.payload->>'rollNumber' ~ '^[0-9]{1,3}$';
 if roll>999 then roll:=999; end if;
 g:=coalesce(app.guardians->0,'{}'::jsonb);
 today:=((now() at time zone 'Asia/Kolkata')::date)::text;
 payload:=jsonb_build_object('name',app.applicant->>'name','admissionNumber',num,'rollNumber',roll,
  'dob',coalesce(app.applicant->>'dob',''),'gender',coalesce(nullif(app.applicant->>'gender',''),'Unspecified'),
  'bloodGroup',coalesce(nullif(app.applicant->>'bloodGroup',''),'Unknown'),
  'parentName',coalesce(g->>'name',''),'parentPhone',coalesce(g->>'phone',''),'parentEmail',coalesce(g->>'email',''),
  'address',coalesce(app.applicant->>'address',''),'admissionDate',today);
 sid:='stu_'||replace(app.id::text,'-','');
 perform public.enroll_student(sid,app.allocated_section_id,payload,p_fee_amount);

 if p_parent_ids is not null then
  foreach pid in array p_parent_ids loop
   if not exists(select 1 from public.profiles pr where pr.id=pid and pr.role='PARENT' and pr.deactivated_at is null
                  and pr.school_id=a.school_id and pr.session_id=a.session_id) then
    raise exception 'Parent account % is not an active parent in this school', pid using errcode='23514'; end if;
   insert into public.parent_student_links(id,school_id,session_id,parent_id,student_id)
   values (('link_'||substr(replace(pid::text,'-',''),1,12)||'_'||sid)::text,a.school_id,a.session_id,pid,sid)
   on conflict do nothing;
  end loop;
 end if;

 update public.admission_applications set status='ENROLLED', student_id=sid, admission_number=num,
  version=version+1, updated_at=now() where id=app.id returning * into app;
 perform erp_private.admission_event(app,'APPROVED','ENROLLED',a.id,'Enrolled as '||num);
 return to_jsonb(app);
end $$;

create function public.delete_admission_draft(p_id uuid, p_expected_version integer) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; app public.admission_applications;
begin
 a:=erp_private.admissions_actor();
 app:=erp_private.admission_lock(a,p_id,p_expected_version);
 if app.status<>'DRAFT' then raise exception 'Only a draft can be deleted' using errcode='23514'; end if;
 delete from public.admission_applications where id=app.id;
end $$;

create function public.attach_admission_document(p_application uuid, p_file uuid, p_category text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; app public.admission_applications; doc public.admission_documents;
begin
 a:=erp_private.admissions_actor();
 select * into app from public.admission_applications where id=p_application and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Application not found' using errcode='P0002'; end if;
 if app.status in ('REJECTED','ENROLLED') then raise exception 'Documents cannot be changed on a closed application' using errcode='23514'; end if;
 -- inspected_at is set only by the inspect-document function (Android migration 24),
 -- so an unverified upload cannot be attached.
 if not exists(select 1 from public.file_metadata f where f.id=p_file and f.school_id=a.school_id and f.session_id=a.session_id
                and f.inspected_at is not null) then
  raise exception 'File not found in this school, or it has not passed the format check' using errcode='23514'; end if;
 insert into public.admission_documents(school_id,session_id,application_id,file_id,category,created_by)
 values (a.school_id,a.session_id,app.id,p_file,p_category,a.id) returning * into doc;
 return to_jsonb(doc);
end $$;

create function public.detach_admission_document(p_document uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; doc public.admission_documents; st text;
begin
 a:=erp_private.admissions_actor();
 select * into doc from public.admission_documents where id=p_document and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Document not found' using errcode='P0002'; end if;
 select status into st from public.admission_applications where id=doc.application_id;
 if st in ('REJECTED','ENROLLED') then raise exception 'Documents cannot be changed on a closed application' using errcode='23514'; end if;
 delete from public.admission_documents where id=doc.id;
end $$;

-- Warn-only duplicate search: same name AND (same date of birth OR same guardian phone).
create function public.find_admission_duplicates(p_name text, p_dob text, p_phone text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; nm text; ph text; out jsonb;
begin
 a:=erp_private.admissions_actor();
 nm:=lower(btrim(coalesce(p_name,''))); ph:=regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
 if length(nm)<3 then return '[]'::jsonb; end if;
 select coalesce(jsonb_agg(r),'[]'::jsonb) into out from (
  select jsonb_build_object('kind','application','id',x.id,'name',x.applicant->>'name','status',x.status) r
   from public.admission_applications x
   where x.school_id=a.school_id and x.session_id=a.session_id and x.status<>'REJECTED'
    and lower(btrim(x.applicant->>'name'))=nm
    and ((coalesce(p_dob,'')<>'' and x.applicant->>'dob'=p_dob)
      or (ph<>'' and exists(select 1 from jsonb_array_elements(x.guardians) g where regexp_replace(coalesce(g->>'phone',''),'[^0-9]','','g')=ph)))
  union all
  select jsonb_build_object('kind','student','id',s.id,'name',s.payload->>'name','status',coalesce(s.payload->>'status','ACTIVE'))
   from public.students s
   where s.school_id=a.school_id and s.session_id=a.session_id
    and lower(btrim(s.payload->>'name'))=nm
    and ((coalesce(p_dob,'')<>'' and s.payload->>'dob'=p_dob)
      or (ph<>'' and regexp_replace(coalesce(s.payload->>'parentPhone',''),'[^0-9]','','g')=ph))
  limit 10) t;
 return out;
end $$;

revoke all on function public.create_admission_application(jsonb), public.update_admission_application(uuid,jsonb,integer),
 public.submit_admission_application(uuid,integer), public.review_admission_application(uuid,text,text,text,integer),
 public.allocate_admission_section(uuid,text,integer), public.finalize_admission(uuid,bigint,uuid[],integer),
 public.delete_admission_draft(uuid,integer), public.attach_admission_document(uuid,uuid,text),
 public.detach_admission_document(uuid), public.find_admission_duplicates(text,text,text) from public, anon;
grant execute on function public.create_admission_application(jsonb), public.update_admission_application(uuid,jsonb,integer),
 public.submit_admission_application(uuid,integer), public.review_admission_application(uuid,text,text,text,integer),
 public.allocate_admission_section(uuid,text,integer), public.finalize_admission(uuid,bigint,uuid[],integer),
 public.delete_admission_draft(uuid,integer), public.attach_admission_document(uuid,uuid,text),
 public.detach_admission_document(uuid), public.find_admission_duplicates(text,text,text) to authenticated;

-- Rollback notes: drop the public.*_admission* functions and finalize_admission,
-- the erp_private helpers (admissions_actor, check_keys, admission_text,
-- admission_policy, clean_admission, admission_event, admission_lock,
-- allocate_section), then tables admission_documents, admission_status_events,
-- admission_applications, admission_counters. Students created by
-- finalize_admission stay; they are ordinary students rows.
commit;
