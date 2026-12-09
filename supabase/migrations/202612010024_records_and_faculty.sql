begin;
-- Operational records, faculty, renames and document protection (migration 24).
--
-- 1. record_revisions: before/after history written by the RPCs below.
-- 2. Expenses: edits and voids go through RPCs with a reason and a revision;
--    direct writes on public.expenses are revoked (the table is panel-owned).
--    A financial record is never deleted: it is voided and stays visible.
-- 3. Calendar events, library books, inventory and transport routes: validated
--    save and delete RPCs with revisions. These tables belong to the Android
--    base; their existing grants are left as they are.
-- 4. Faculty: validated profile edit, archive/restore and section assignment.
-- 5. Class and section rename in one transaction. Grade and division are also
--    stored as text inside student, fee, timetable, assignment, exam and
--    study-material payloads and in teachers.assignedClasses, so each affected
--    row is updated by its section id, never by a text search.
-- 6. Admission documents are protected from the "unlinked file" delete rule.
--
-- Additive; the only replaced function is erp_private.owns_unlinked_file, and
-- the replacement is strictly narrower (see section 6). Rollback notes at the end.

-- ------------------------------------------------------------ 1. revisions
create table public.record_revisions (
 id bigint generated always as identity primary key,
 school_id text not null,
 session_id text not null,
 table_name text not null,
 record_id text not null,
 action text not null check (action in ('CREATE','UPDATE','DELETE','VOID','ARCHIVE','RESTORE','RENAME','ASSIGN')),
 before jsonb,
 after jsonb,
 reason text not null default '' check (char_length(reason) <= 500),
 actor_id uuid not null,
 created_at timestamptz not null default now(),
 foreign key (school_id, session_id) references public.academic_sessions(school_id, id)
);
create index record_revisions_record on public.record_revisions (school_id, session_id, table_name, record_id, id);
create index record_revisions_recent on public.record_revisions (school_id, session_id, created_at desc);
alter table public.record_revisions enable row level security;
revoke all on public.record_revisions from anon, authenticated;
create policy record_revisions_read on public.record_revisions for select to authenticated
 using (erp_private.context_ok(school_id, session_id) and erp_private.staff());
grant select on public.record_revisions to authenticated;
grant select on public.record_revisions to service_role;

create function erp_private.revise(a public.profiles, t text, rid text, act text, b jsonb, f jsonb, why text) returns void
language sql security definer set search_path='' as $$
 insert into public.record_revisions(school_id,session_id,table_name,record_id,action,before,after,reason,actor_id)
 values (a.school_id,a.session_id,t,rid,act,b,f,coalesce(why,''),a.id);
$$;

-- A reason is required for changes to money and for removals.
create function erp_private.need_reason(why text, label text) returns text
language plpgsql immutable set search_path='' as $$
declare r text:=btrim(coalesce(why,''));
begin
 if length(r)<3 then raise exception 'A reason of at least 3 characters is required to %', label using errcode='23514'; end if;
 if length(r)>500 then raise exception 'The reason is too long (max 500 characters)' using errcode='23514'; end if;
 return r;
end $$;

create function erp_private.whole_number(p jsonb, k text, lo bigint, hi bigint, req boolean default true) returns bigint
language plpgsql immutable set search_path='' as $$
declare v bigint;
begin
 if p->k is null or jsonb_typeof(p->k)='null' then
  if req then raise exception '% is required', k using errcode='23514'; end if;
  return null;
 end if;
 if jsonb_typeof(p->k)<>'number' or (p->>k) !~ '^-?[0-9]{1,15}$' then raise exception '% must be a whole number', k using errcode='23514'; end if;
 v:=(p->>k)::bigint;
 if v<lo or v>hi then raise exception '% must be between % and %', k, lo, hi using errcode='23514'; end if;
 return v;
end $$;

-- ------------------------------------------------------------ 2. expenses
create function public.save_expense(p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.expenses; rid text; d text; cat text; clean jsonb; why text; amt bigint; res public.expenses;
begin
 a:=erp_private.admissions_actor();
 perform erp_private.check_keys(p_payload, array['date','category','paidTo','amountPaise','note'], 'expense');
 d:=erp_private.admission_text(p_payload,'date',10,true);
 if d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Date must be YYYY-MM-DD' using errcode='23514'; end if;
 begin perform d::date; exception when others then raise exception 'Date is not a real date' using errcode='23514'; end;
 if d::date>current_date then raise exception 'An expense cannot be dated in the future' using errcode='23514'; end if;
 cat:=erp_private.admission_text(p_payload,'category',20,true);
 if cat not in ('SUPPLIES','REPAIRS','UTILITIES','SALARY','TRANSPORT','EVENTS','OTHER') then raise exception 'Unknown expense category' using errcode='23514'; end if;
 amt:=erp_private.whole_number(p_payload,'amountPaise',1,1000000000000);
 clean:=jsonb_build_object('date',d,'category',cat,'paidTo',erp_private.admission_text(p_payload,'paidTo',120,true),
  'amountPaise',amt,'note',erp_private.admission_text(p_payload,'note',500));
 if length(clean->>'paidTo')<2 then raise exception 'paidTo is too short' using errcode='23514'; end if;
 if p_id is null or btrim(p_id)='' then
  rid:='exp_'||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  insert into public.expenses(id,school_id,session_id,payload)
  values (rid,a.school_id,a.session_id,clean||jsonb_build_object('id',rid,'status','ACTIVE','recordedBy',a.name,'recordedAt',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI:SS"+05:30"')))
  returning * into res;
  perform erp_private.revise(a,'expenses',rid,'CREATE',null,res.payload,coalesce(p_reason,''));
 else
  why:=erp_private.need_reason(p_reason,'change an expense');
  select * into old from public.expenses where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
  if not found then raise exception 'Expense not found' using errcode='P0002'; end if;
  if coalesce(old.payload->>'status','ACTIVE')='VOID' then raise exception 'A voided expense cannot be edited' using errcode='23514'; end if;
  update public.expenses set payload=old.payload||clean||jsonb_build_object('lastEditedBy',a.name,'lastEditedAt',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI:SS"+05:30"'))
   where id=old.id returning * into res;
  perform erp_private.revise(a,'expenses',old.id,'UPDATE',old.payload,res.payload,why);
 end if;
 return to_jsonb(res);
end $$;

create function public.void_expense(p_id text, p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old public.expenses; res public.expenses; why text;
begin
 a:=erp_private.admissions_actor();
 why:=erp_private.need_reason(p_reason,'void an expense');
 select * into old from public.expenses where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Expense not found' using errcode='P0002'; end if;
 if coalesce(old.payload->>'status','ACTIVE')='VOID' then raise exception 'This expense is already void' using errcode='23514'; end if;
 update public.expenses set payload=old.payload||jsonb_build_object('status','VOID','voidReason',why,'voidedBy',a.name,
   'voidedAt',to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI:SS"+05:30"'))
  where id=old.id returning * into res;
 perform erp_private.revise(a,'expenses',old.id,'VOID',old.payload,res.payload,why);
 return to_jsonb(res);
end $$;

-- Direct writes are closed: every create, edit and void is validated and has a revision.
revoke insert, update, delete on public.expenses from authenticated;

-- Totals for the Expense screen, computed in the database so the browser needs only one page.
-- Voided expenses are excluded. The month is the current month in India time.
create function public.expense_totals() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.profiles; m text:=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM');
begin
 a:=erp_private.admissions_actor();
 return (select jsonb_build_object(
   'month',coalesce(sum((e.payload->>'amountPaise')::bigint) filter (where e.payload->>'date' like m||'%'),0),
   'session',coalesce(sum((e.payload->>'amountPaise')::bigint),0),
   'count',count(*),'voided',(select count(*) from public.expenses v where v.school_id=a.school_id and v.session_id=a.session_id and v.payload->>'status'='VOID'))
  from public.expenses e where e.school_id=a.school_id and e.session_id=a.session_id and coalesce(e.payload->>'status','ACTIVE')<>'VOID');
end $$;

-- Totals for the Fees and Receipts screens, computed in the database (read-only).
create function public.fee_totals() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.profiles;
begin
 a:=erp_private.admissions_actor();
 return (select jsonb_build_object('billed',coalesce(sum((f.payload->>'totalFee')::bigint),0),
  'collected',coalesce(sum((f.payload->>'paidAmount')::bigint),0),'records',count(*))
  from public.fee_records f where f.school_id=a.school_id and f.session_id=a.session_id);
end $$;

create function public.receipt_totals() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.profiles;
begin
 a:=erp_private.admissions_actor();
 return (select jsonb_build_object('amount',coalesce(sum(r.amount),0),'count',count(*))
  from public.fee_payment_receipts r where r.school_id=a.school_id and r.session_id=a.session_id);
end $$;

-- --------------------------------- 3. events, library, inventory, transport
create function erp_private.clean_catalog(t text, p jsonb, old jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare out jsonb; v text; total bigint; avail bigint; cap bigint; assigned bigint; stops jsonb:='[]'::jsonb; el jsonb; d text; m text;
begin
 if jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid record' using errcode='23514'; end if;
 if octet_length(p::text)>16384 then raise exception 'Record is too large' using errcode='23514'; end if;
 if t='events' then
  perform erp_private.check_keys(p,array['id','schoolId','title','description','date','time','location','category','organizer'],'event');
  d:=erp_private.admission_text(p,'date',11,true);
  if d !~ '^[0-9]{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4}$' then raise exception 'Date must look like 05 Nov 2026' using errcode='23514'; end if;
  begin perform to_date(d,'DD Mon YYYY'); if to_char(to_date(d,'DD Mon YYYY'),'DD Mon YYYY')<>d then raise exception 'x'; end if;
  exception when others then raise exception 'Date is not a real date' using errcode='23514'; end;
  v:=erp_private.admission_text(p,'time',10);
  if v<>'' and v !~ '^[0-9]{1,2}:[0-9]{2}$' then raise exception 'Time must look like 09:00' using errcode='23514'; end if;
  m:=erp_private.admission_text(p,'category',20);
  if m not in ('ACADEMIC','SPORTS','CULTURAL','MEETING','EXAM','HOLIDAY','OTHER') then raise exception 'Unknown event category' using errcode='23514'; end if;
  out:=jsonb_build_object('title',erp_private.admission_text(p,'title',160,true),'description',erp_private.admission_text(p,'description',300),
   'date',d,'time',v,'location',erp_private.admission_text(p,'location',120),'category',m,'organizer',erp_private.admission_text(p,'organizer',80));
 elsif t='library_books' then
  perform erp_private.check_keys(p,array['id','schoolId','title','author','isbn','category','totalCopies','availableCopies','shelfLocation','issuedCount'],'book');
  total:=erp_private.whole_number(p,'totalCopies',1,9999);
  avail:=erp_private.whole_number(p,'availableCopies',0,9999);
  if avail>total then raise exception 'Available copies cannot exceed total copies' using errcode='23514'; end if;
  -- Issue and return happen in the app; the issued counter is never taken from the client.
  out:=jsonb_build_object('title',erp_private.admission_text(p,'title',160,true),'author',erp_private.admission_text(p,'author',120),
   'isbn',erp_private.admission_text(p,'isbn',20),'category',erp_private.admission_text(p,'category',40),'totalCopies',total,
   'availableCopies',avail,'shelfLocation',erp_private.admission_text(p,'shelfLocation',40),
   'issuedCount',coalesce((old->>'issuedCount')::bigint,0));
 elsif t='inventory' then
  perform erp_private.check_keys(p,array['id','schoolId','itemName','category','location','quantity','condition','purchaseDate','estimatedValue'],'asset');
  out:=jsonb_build_object('itemName',erp_private.admission_text(p,'itemName',160,true),'category',erp_private.admission_text(p,'category',60),
   'location',erp_private.admission_text(p,'location',80),'quantity',erp_private.whole_number(p,'quantity',0,1000000),
   'condition',erp_private.admission_text(p,'condition',40),'purchaseDate',erp_private.admission_text(p,'purchaseDate',20),
   'estimatedValue',coalesce(erp_private.whole_number(p,'estimatedValue',0,1000000000000,false),0));
 elsif t='transport_routes' then
  perform erp_private.check_keys(p,array['id','schoolId','routeNumber','routeName','vehicleNumber','driverName','driverPhone','totalCapacity','assignedStudents','stops','pickupStartTime','dropStartTime','monthlyFare'],'route');
  cap:=erp_private.whole_number(p,'totalCapacity',1,200);
  assigned:=coalesce(erp_private.whole_number(p,'assignedStudents',0,200,false),0);
  if assigned>cap then raise exception 'Assigned students cannot exceed the vehicle capacity' using errcode='23514'; end if;
  if p ? 'stops' then
   if jsonb_typeof(p->'stops')<>'array' or jsonb_array_length(p->'stops')>40 then raise exception 'Stops must be a list of at most 40' using errcode='23514'; end if;
   for el in select value from jsonb_array_elements(p->'stops') loop
    if jsonb_typeof(el)<>'string' or length(btrim(el#>>'{}'))<1 or length(el#>>'{}')>80 then raise exception 'Each stop must be 1 to 80 characters' using errcode='23514'; end if;
    stops:=stops||jsonb_build_array(btrim(el#>>'{}'));
   end loop;
  end if;
  foreach v in array array[erp_private.admission_text(p,'pickupStartTime',5),erp_private.admission_text(p,'dropStartTime',5)] loop
   if v<>'' and v !~ '^[0-9]{2}:[0-9]{2}$' then raise exception 'Times must look like 07:15' using errcode='23514'; end if;
  end loop;
  v:=erp_private.admission_text(p,'driverPhone',20);
  if v<>'' and v !~ '^[+0-9][0-9 ()-]{5,19}$' then raise exception 'Driver phone number is not valid' using errcode='23514'; end if;
  out:=jsonb_build_object('routeNumber',erp_private.admission_text(p,'routeNumber',20,true),'routeName',erp_private.admission_text(p,'routeName',80,true),
   'vehicleNumber',erp_private.admission_text(p,'vehicleNumber',20),'driverName',erp_private.admission_text(p,'driverName',80),'driverPhone',v,
   'totalCapacity',cap,'assignedStudents',assigned,'stops',stops,'pickupStartTime',erp_private.admission_text(p,'pickupStartTime',5),
   'dropStartTime',erp_private.admission_text(p,'dropStartTime',5),'monthlyFare',coalesce(erp_private.whole_number(p,'monthlyFare',0,100000000,false),0));
 else
  raise exception 'Unknown record type' using errcode='23514';
 end if;
 return out;
end $$;

create function public.save_catalog_record(p_table text, p_id text, p_payload jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old jsonb; clean jsonb; rid text; res jsonb; prefix text; why text;
begin
 a:=erp_private.admissions_actor();
 if p_table not in ('events','library_books','inventory','transport_routes') then raise exception 'Unknown record type' using errcode='23514'; end if;
 prefix:=case p_table when 'events' then 'evt_' when 'library_books' then 'book_' when 'inventory' then 'inv_' else 'route_' end;
 if p_id is not null and btrim(p_id)<>'' then
  execute format('select payload from public.%I where id=$1 and school_id=$2 and session_id=$3 for update',p_table) into old using p_id,a.school_id,a.session_id;
  if old is null then raise exception 'Record not found' using errcode='P0002'; end if;
  why:=coalesce(p_reason,'');
  clean:=erp_private.clean_catalog(p_table,p_payload,old);
  rid:=p_id;
  clean:=clean||jsonb_build_object('id',rid,'schoolId',a.school_id);
  execute format('update public.%I set payload=$1 where id=$2 and school_id=$3 and session_id=$4 returning payload',p_table) into res using clean,rid,a.school_id,a.session_id;
  perform erp_private.revise(a,p_table,rid,'UPDATE',old,res,why);
 else
  clean:=erp_private.clean_catalog(p_table,p_payload,null);
  rid:=prefix||substr(replace(gen_random_uuid()::text,'-',''),1,16);
  clean:=clean||jsonb_build_object('id',rid,'schoolId',a.school_id);
  execute format('insert into public.%I(id,school_id,session_id,owner_id,payload) values ($1,$2,$3,$4,$5) returning payload',p_table) into res using rid,a.school_id,a.session_id,a.id,clean;
  perform erp_private.revise(a,p_table,rid,'CREATE',null,res,coalesce(p_reason,''));
 end if;
 return jsonb_build_object('id',rid,'payload',res);
end $$;

create function public.delete_catalog_record(p_table text, p_id text, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare a public.profiles; old jsonb; why text;
begin
 a:=erp_private.admissions_actor();
 if p_table not in ('events','library_books','inventory','transport_routes') then raise exception 'Unknown record type' using errcode='23514'; end if;
 why:=erp_private.need_reason(p_reason,'remove a record');
 execute format('select payload from public.%I where id=$1 and school_id=$2 and session_id=$3 for update',p_table) into old using p_id,a.school_id,a.session_id;
 if old is null then raise exception 'Record not found' using errcode='P0002'; end if;
 if p_table='library_books' and (coalesce((old->>'availableCopies')::bigint,0)<coalesce((old->>'totalCopies')::bigint,0)) then
  raise exception 'Some copies are still issued. Return them before removing the book' using errcode='23514'; end if;
 if p_table='transport_routes' and coalesce((old->>'assignedStudents')::bigint,0)>0 then
  raise exception 'Students are assigned to this route. Reassign them before removing it' using errcode='23514'; end if;
 execute format('delete from public.%I where id=$1 and school_id=$2 and session_id=$3',p_table) using p_id,a.school_id,a.session_id;
 perform erp_private.revise(a,p_table,p_id,'DELETE',old,null,why);
end $$;

-- --------------------------------------------------------------- 4. faculty
create function erp_private.teacher_labels(a public.profiles, p_profile uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(c.grade||'-'||s.division order by c.grade, s.division),'[]'::jsonb)
 from public.section_teachers st
 join public.sections s on s.id=st.section_id and s.school_id=st.school_id and s.session_id=st.session_id
 join public.classes c on c.id=s.class_id and c.school_id=s.school_id and c.session_id=s.session_id
 where st.profile_id=p_profile and st.school_id=a.school_id and st.session_id=a.session_id;
$$;

create function public.save_faculty_profile(p_id text, p_patch jsonb, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; t public.teachers; clean jsonb:='{}'::jsonb; v text; subj jsonb:='[]'::jsonb; el jsonb; res public.teachers;
begin
 a:=erp_private.admissions_actor();
 select * into t from public.teachers where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Faculty record not found' using errcode='P0002'; end if;
 perform erp_private.check_keys(p_patch,array['employeeId','name','dob','gender','department','designation','qualification','phone','subjects','experienceYears','joiningDate','weeklyPeriods'],'faculty');
 if p_patch ? 'name' then
  v:=erp_private.admission_text(p_patch,'name',120,true);
  if length(v)<3 then raise exception 'Name must be at least 3 characters' using errcode='23514'; end if;
  clean:=clean||jsonb_build_object('name',v);
 end if;
 foreach v in array array['employeeId','dob','gender','department','designation','qualification','phone','joiningDate'] loop
  if p_patch ? v then clean:=clean||jsonb_build_object(v,erp_private.admission_text(p_patch,v,case v when 'qualification' then 120 when 'department' then 80 when 'designation' then 80 else 40 end)); end if;
 end loop;
 if p_patch ? 'phone' and clean->>'phone'<>'' and clean->>'phone' !~ '^[+0-9][0-9 ()-]{5,23}$' then raise exception 'Phone number is not valid' using errcode='23514'; end if;
 if p_patch ? 'subjects' then
  if jsonb_typeof(p_patch->'subjects')<>'array' or jsonb_array_length(p_patch->'subjects')>12 then raise exception 'Subjects must be a list of at most 12' using errcode='23514'; end if;
  for el in select value from jsonb_array_elements(p_patch->'subjects') loop
   if jsonb_typeof(el)<>'string' or length(btrim(el#>>'{}'))<1 or length(el#>>'{}')>60 then raise exception 'Each subject must be 1 to 60 characters' using errcode='23514'; end if;
   subj:=subj||jsonb_build_array(btrim(el#>>'{}'));
  end loop;
  clean:=clean||jsonb_build_object('subjects',subj);
 end if;
 if p_patch ? 'experienceYears' then clean:=clean||jsonb_build_object('experienceYears',erp_private.whole_number(p_patch,'experienceYears',0,60)); end if;
 if p_patch ? 'weeklyPeriods' then clean:=clean||jsonb_build_object('weeklyPeriods',erp_private.whole_number(p_patch,'weeklyPeriods',0,80)); end if;
 update public.teachers set payload=t.payload||clean where id=t.id returning * into res;
 if clean ? 'name' then update public.profiles set name=clean->>'name' where id=t.profile_id and school_id=a.school_id; end if;
 perform erp_private.revise(a,'teachers',t.id,'UPDATE',t.payload,res.payload,coalesce(p_reason,''));
 return to_jsonb(res);
end $$;

create function public.set_teacher_sections(p_id text, p_sections text[], p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; t public.teachers; sec text; ids text[]; before jsonb; res public.teachers;
begin
 a:=erp_private.admissions_actor();
 select * into t from public.teachers where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Faculty record not found' using errcode='P0002'; end if;
 if coalesce(t.payload->>'status','ACTIVE')='ARCHIVED' then raise exception 'Restore this faculty member before assigning sections' using errcode='23514'; end if;
 ids:=array(select distinct x from unnest(coalesce(p_sections,'{}')) x);
 if coalesce(array_length(ids,1),0)>12 then raise exception 'At most 12 sections per teacher' using errcode='23514'; end if;
 foreach sec in array ids loop
  if not exists(select 1 from public.sections s where s.id=sec and s.school_id=a.school_id and s.session_id=a.session_id) then
   raise exception 'Section % is not in this school and session', sec using errcode='23514'; end if;
 end loop;
 before:=erp_private.teacher_labels(a,t.profile_id);
 delete from public.section_teachers where profile_id=t.profile_id and school_id=a.school_id and session_id=a.session_id;
 foreach sec in array ids loop
  insert into public.section_teachers(id,school_id,session_id,section_id,profile_id)
  values (left('st_'||t.id||'_'||sec,120),a.school_id,a.session_id,sec,t.profile_id);
 end loop;
 update public.teachers set payload=t.payload||jsonb_build_object('assignedClasses',erp_private.teacher_labels(a,t.profile_id)) where id=t.id returning * into res;
 perform erp_private.revise(a,'teachers',t.id,'ASSIGN',jsonb_build_object('assignedClasses',before),jsonb_build_object('assignedClasses',res.payload->'assignedClasses'),coalesce(p_reason,''));
 return to_jsonb(res);
end $$;

create function public.set_teacher_archived(p_id text, p_archived boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; t public.teachers; why text; kept text[]; sec text; res public.teachers;
begin
 a:=erp_private.admissions_actor();
 why:=erp_private.need_reason(p_reason,case when p_archived then 'archive a faculty member' else 'restore a faculty member' end);
 select * into t from public.teachers where id=p_id and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Faculty record not found' using errcode='P0002'; end if;
 if t.profile_id=a.id then raise exception 'You cannot archive your own record' using errcode='23514'; end if;
 if p_archived then
  if coalesce(t.payload->>'status','ACTIVE')='ARCHIVED' then raise exception 'Already archived' using errcode='23514'; end if;
  kept:=array(select st.section_id from public.section_teachers st where st.profile_id=t.profile_id and st.school_id=a.school_id and st.session_id=a.session_id);
  delete from public.section_teachers where profile_id=t.profile_id and school_id=a.school_id and session_id=a.session_id;
  update public.teachers set payload=t.payload||jsonb_build_object('status','ARCHIVED','archivedAt',now(),'archivedBy',a.name,'archivedSections',to_jsonb(kept),'assignedClasses','[]'::jsonb)
   where id=t.id returning * into res;
  perform erp_private.revise(a,'teachers',t.id,'ARCHIVE',t.payload,res.payload,why);
 else
  if coalesce(t.payload->>'status','ACTIVE')<>'ARCHIVED' then raise exception 'This faculty member is not archived' using errcode='23514'; end if;
  for sec in select value from jsonb_array_elements_text(coalesce(t.payload->'archivedSections','[]'::jsonb)) loop
   if exists(select 1 from public.sections s where s.id=sec and s.school_id=a.school_id and s.session_id=a.session_id) then
    insert into public.section_teachers(id,school_id,session_id,section_id,profile_id)
    values (left('st_'||t.id||'_'||sec,120),a.school_id,a.session_id,sec,t.profile_id) on conflict do nothing;
   end if;
  end loop;
  update public.teachers set payload=(t.payload-'archivedAt'-'archivedBy'-'archivedSections')||jsonb_build_object('status','ACTIVE')
   where id=t.id returning * into res;
  update public.teachers set payload=payload||jsonb_build_object('assignedClasses',erp_private.teacher_labels(a,t.profile_id)) where id=t.id returning * into res;
  perform erp_private.revise(a,'teachers',t.id,'RESTORE',t.payload,res.payload,why);
 end if;
 return to_jsonb(res);
end $$;

-- ---------------------------------------------------- 5. class/section rename
create function erp_private.relabel(a public.profiles, sec_ids text[], new_grade text, new_div text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare counts jsonb:='{}'::jsonb; n bigint; tbl text; patch jsonb:='{}'::jsonb;
begin
 if new_grade is not null then patch:=patch||jsonb_build_object('classGrade',new_grade); end if;
 if new_div is not null then patch:=patch||jsonb_build_object('division',new_div); end if;
 foreach tbl in array array['students','fee_records','timetables','assignments','exams','study_materials'] loop
  execute format($f$update public.%I set payload=payload||(select jsonb_object_agg(key,value) from jsonb_each($1) where payload ? key)
    where school_id=$2 and session_id=$3 and section_id=any($4) and exists(select 1 from jsonb_each($1) j where payload ? j.key)$f$, tbl)
   using patch, a.school_id, a.session_id, sec_ids;
  get diagnostics n = row_count;
  counts:=counts||jsonb_build_object(tbl,n);
 end loop;
 return counts;
end $$;

create function public.rename_class(p_class text, p_grade text, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; c public.classes; g text:=btrim(coalesce(p_grade,'')); secs text[]; counts jsonb; t record; labels jsonb; changed bigint:=0;
begin
 a:=erp_private.admissions_actor();
 if g !~ '^[A-Za-z0-9][A-Za-z0-9 ./+-]{0,19}$' then raise exception 'Grade must be 1 to 20 letters, digits, spaces or . / + -' using errcode='23514'; end if;
 select * into c from public.classes where id=p_class and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Class not found' using errcode='P0002'; end if;
 if c.grade=g then raise exception 'The class already has that name' using errcode='23514'; end if;
 if exists(select 1 from public.classes x where x.school_id=a.school_id and x.session_id=a.session_id and lower(x.grade)=lower(g) and x.id<>c.id) then
  raise exception 'Another class is already named %', g using errcode='23514'; end if;
 secs:=array(select s.id from public.sections s where s.class_id=c.id and s.school_id=a.school_id and s.session_id=a.session_id);
 update public.classes set grade=g where id=c.id;
 counts:=erp_private.relabel(a,secs,g,null);
 -- teachers.assignedClasses holds "grade-division" labels; replace only the exact labels of this class's sections.
 for t in select te.id, te.payload from public.teachers te where te.school_id=a.school_id and te.session_id=a.session_id and jsonb_typeof(te.payload->'assignedClasses')='array' loop
  labels:=(select coalesce(jsonb_agg(case when exists(select 1 from public.sections s where s.id=any(secs) and c.grade||'-'||s.division=x.value) then to_jsonb(g||'-'||substr(x.value,length(c.grade)+2)) else to_jsonb(x.value) end order by x.ord),'[]'::jsonb)
           from jsonb_array_elements_text(t.payload->'assignedClasses') with ordinality x(value,ord));
  if labels is distinct from t.payload->'assignedClasses' then
   update public.teachers set payload=payload||jsonb_build_object('assignedClasses',labels) where id=t.id; changed:=changed+1;
  end if;
 end loop;
 counts:=counts||jsonb_build_object('teachers',changed);
 perform erp_private.revise(a,'classes',c.id,'RENAME',jsonb_build_object('grade',c.grade),jsonb_build_object('grade',g,'updated',counts),coalesce(p_reason,''));
 return jsonb_build_object('class',c.id,'grade',g,'updated',counts);
end $$;

create function public.rename_section(p_section text, p_division text, p_reason text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.profiles; s public.sections; c public.classes; d text:=upper(btrim(coalesce(p_division,''))); counts jsonb; t record; labels jsonb; changed bigint:=0; oldl text; newl text;
begin
 a:=erp_private.admissions_actor();
 if d !~ '^[A-Z0-9]{1,3}$' then raise exception 'Division must be 1 to 3 letters or digits' using errcode='23514'; end if;
 select * into s from public.sections where id=p_section and school_id=a.school_id and session_id=a.session_id for update;
 if not found then raise exception 'Section not found' using errcode='P0002'; end if;
 select * into c from public.classes where id=s.class_id and school_id=a.school_id and session_id=a.session_id;
 if upper(s.division)=d then raise exception 'The section already has that name' using errcode='23514'; end if;
 if exists(select 1 from public.sections x where x.class_id=s.class_id and x.school_id=a.school_id and x.session_id=a.session_id and upper(x.division)=d and x.id<>s.id) then
  raise exception 'This class already has a section %', d using errcode='23514'; end if;
 oldl:=c.grade||'-'||s.division; newl:=c.grade||'-'||d;
 update public.sections set division=d where id=s.id;
 counts:=erp_private.relabel(a,array[s.id],null,d);
 for t in select te.id, te.payload from public.teachers te where te.school_id=a.school_id and te.session_id=a.session_id and jsonb_typeof(te.payload->'assignedClasses')='array' loop
  labels:=(select coalesce(jsonb_agg(to_jsonb(case when x.value=oldl then newl else x.value end) order by x.ord),'[]'::jsonb)
           from jsonb_array_elements_text(t.payload->'assignedClasses') with ordinality x(value,ord));
  if labels is distinct from t.payload->'assignedClasses' then
   update public.teachers set payload=payload||jsonb_build_object('assignedClasses',labels) where id=t.id; changed:=changed+1;
  end if;
 end loop;
 counts:=counts||jsonb_build_object('teachers',changed);
 perform erp_private.revise(a,'sections',s.id,'RENAME',jsonb_build_object('division',s.division),jsonb_build_object('division',d,'updated',counts),coalesce(p_reason,''));
 return jsonb_build_object('section',s.id,'division',d,'updated',counts);
end $$;

-- ------------------------------------------ 6. protect admission documents
-- Android's rule lets an owner delete a stored object while no file_grants row
-- links it. Admission documents are linked through admission_documents instead,
-- so they would look unlinked. This keeps the original rule and adds one more
-- condition, so it can only remove permissions, never add them.
create or replace function erp_private.owns_unlinked_file(path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.file_metadata f where f.object_path=path and f.owner_id=auth.uid()
 and erp_private.context_ok(f.school_id,f.session_id) and not exists(select 1 from public.file_grants g where g.file_id=f.id)
 and not exists(select 1 from public.admission_documents d where d.file_id=f.id))
$$;

-- ----------------------------------------------------------------- grants
revoke all on function erp_private.revise(public.profiles,text,text,text,jsonb,jsonb,text), erp_private.need_reason(text,text),
 erp_private.whole_number(jsonb,text,bigint,bigint,boolean), erp_private.clean_catalog(text,jsonb,jsonb),
 erp_private.teacher_labels(public.profiles,uuid), erp_private.relabel(public.profiles,text[],text,text) from public, anon, authenticated;
revoke all on function public.save_expense(text,jsonb,text), public.void_expense(text,text), public.expense_totals(), public.fee_totals(), public.receipt_totals(),
 public.save_catalog_record(text,text,jsonb,text), public.delete_catalog_record(text,text,text),
 public.save_faculty_profile(text,jsonb,text), public.set_teacher_sections(text,text[],text), public.set_teacher_archived(text,boolean,text),
 public.rename_class(text,text,text), public.rename_section(text,text,text) from public, anon;
grant execute on function public.save_expense(text,jsonb,text), public.void_expense(text,text), public.expense_totals(), public.fee_totals(), public.receipt_totals(),
 public.save_catalog_record(text,text,jsonb,text), public.delete_catalog_record(text,text,text),
 public.save_faculty_profile(text,jsonb,text), public.set_teacher_sections(text,text[],text), public.set_teacher_archived(text,boolean,text),
 public.rename_class(text,text,text), public.rename_section(text,text,text) to authenticated;

-- Rollback notes: drop the public functions above and the erp_private helpers; drop table
-- record_revisions (export it first: it is audit evidence); grant insert, update, delete on
-- public.expenses to authenticated again; restore erp_private.owns_unlinked_file from
-- Android migration 202610260012. Renames are not reversible by SQL alone; use rename_class
-- or rename_section with the old name (the revision row shows it).
commit;
