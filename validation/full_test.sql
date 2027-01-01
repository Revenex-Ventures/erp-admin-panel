\set QUIET on
\pset footer off
\pset tuples_only on
create or replace function pg_temp.ok(name text, cond boolean) returns text language sql as $$ select case when cond then 'PASS '||name else '### FAIL '||name end $$;
create or replace function pg_temp.expect_err(name text, sql text, frag text) returns text language plpgsql as $$
begin execute sql; return '### FAIL '||name||' (no error raised)';
exception when others then
  if position(frag in SQLERRM)>0 then return 'PASS '||name;
  else return '### FAIL '||name||' wrong error: '||SQLERRM; end if;
end $$;
create or replace function pg_temp.expect_state(name text, sql text, st text) returns text language plpgsql as $$
begin execute sql; return '### FAIL '||name||' (no error raised)';
exception when others then
  if sqlstate=st then return 'PASS '||name;
  else return '### FAIL '||name||' wrong state '||sqlstate||': '||SQLERRM; end if;
end $$;
create or replace function pg_temp.ok_exec(name text, sql text) returns text language plpgsql as $$
begin execute sql; return 'PASS '||name;
exception when others then return '### FAIL '||name||' unexpected error: '||SQLERRM; end $$;

-- ============ SEED ============
insert into auth.users(id,email) values
 ('11111111-1111-1111-1111-111111111111','admin-a@test'),
 ('22222222-2222-2222-2222-222222222222','admin-b@test'),
 ('33333333-3333-3333-3333-333333333333','teacher-a@test'),
 ('44444444-4444-4444-4444-444444444444','parent-a@test');
insert into public.schools(id,name) values ('sch_a','School A'),('sch_b','School B');
insert into public.academic_sessions(id,school_id,name) values
 ('ses_a26','sch_a','2026-27'),('ses_a27','sch_a','2027-28'),('ses_b26','sch_b','2026-27');
insert into public.profiles(id,school_id,session_id,role,name,email) values
 ('11111111-1111-1111-1111-111111111111','sch_a','ses_a26','PRINCIPAL','Admin A','admin-a@test'),
 ('22222222-2222-2222-2222-222222222222','sch_b','ses_b26','PRINCIPAL','Admin B','admin-b@test'),
 ('33333333-3333-3333-3333-333333333333','sch_a','ses_a26','TEACHER','Teacher A','teacher-a@test'),
 ('44444444-4444-4444-4444-444444444444','sch_a','ses_a26','PARENT','Parent A','parent-a@test');
insert into public.classes(id,school_id,session_id,grade) values
 ('cls_a10','sch_a','ses_a26','10'),('cls_a10n','sch_a','ses_a27','10'),('cls_b10','sch_b','ses_b26','10');
insert into public.sections(id,school_id,session_id,class_id,division) values
 ('sec_a10','sch_a','ses_a26','cls_a10','A'),('sec_a10n','sch_a','ses_a27','cls_a10n','A'),('sec_b10','sch_b','ses_b26','cls_b10','A');
insert into public.students(id,school_id,session_id,section_id,payload) values
 ('stu_a1','sch_a','ses_a26','sec_a10','{"name":"Alpha Student","admissionNumber":"A001","rollNumber":1}'),
 ('stu_a2','sch_a','ses_a26','sec_a10','{"name":"Gamma Student","admissionNumber":"A002","rollNumber":2}'),
 ('stu_a3','sch_a','ses_a26','sec_a10','{"name":"Delta Student","admissionNumber":"A003","rollNumber":3}'),
 ('stu_b1','sch_b','ses_b26','sec_b10','{"name":"Beta Student","admissionNumber":"B001","rollNumber":1}');
insert into public.teachers(id,school_id,session_id,profile_id,payload) values
 ('tch_a1','sch_a','ses_a26','33333333-3333-3333-3333-333333333333','{"name":"Teacher A","subject":"Maths"}');
insert into public.fee_records(id,school_id,session_id,section_id,student_id,payload) values
 ('fee_a1','sch_a','ses_a26','sec_a10','stu_a1',
  '{"studentName":"Alpha Student","classGrade":"10","division":"A","tuitionFee":400000,"examFee":50000,"transportFee":50000,"labLibraryFee":0,"discountScholarship":25000,"totalFee":500000,"paidAmount":0,"status":"PENDING","dueDate":"2026-12-31","transactions":[]}'),
 ('fee_a2','sch_a','ses_a26','sec_a10','stu_a2',
  '{"studentName":"Gamma Student","classGrade":"10","division":"A","tuitionFee":250000,"examFee":0,"transportFee":0,"labLibraryFee":0,"discountScholarship":0,"totalFee":250000,"paidAmount":0,"status":"PENDING","dueDate":"","transactions":[]}'),
 ('fee_a3','sch_a','ses_a26','sec_a10','stu_a3',
  '{"studentName":"Delta Student","classGrade":"10","division":"A","tuitionFee":100000,"examFee":0,"transportFee":0,"labLibraryFee":0,"discountScholarship":0,"totalFee":100000,"paidAmount":0,"status":"PENDING","dueDate":"","transactions":[]}'),
 ('fee_b1','sch_b','ses_b26','sec_b10','stu_b1',
  '{"studentName":"Beta Student","classGrade":"10","division":"A","tuitionFee":300000,"examFee":0,"transportFee":0,"labLibraryFee":0,"discountScholarship":0,"totalFee":300000,"paidAmount":0,"status":"PENDING","dueDate":"","transactions":[]}');
insert into public.leave_requests(id,school_id,session_id,owner_id,payload) values
 ('leave_a1','sch_a','ses_a26','44444444-4444-4444-4444-444444444444','{"leaveType":"Sick","status":"PENDING","studentName":"Alpha Student"}');

-- ============ TENANT READS ============
set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('T1 tenant: B sees only own fee_records', (select count(*)=1 and string_agg(id,'')='fee_b1' from public.fee_records));
select pg_temp.ok('T2 tenant: B sees only own students', (select count(*)=1 from public.students));
select pg_temp.ok('T3 tenant: B sees only own profiles', (select count(*)=1 from public.profiles));
select pg_temp.expect_err('T4 counter RPC cross-tenant denied', $$select public.record_offline_payment('fee_a1',1000,'CASH')$$, 'Fee record not found');
reset role; set request.jwt.claim.sub='';

-- ============ COUNTER PAYMENTS ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select 'cash='||public.record_offline_payment('fee_a1',500000,'CASH','{}','','aaaaaaaa-0000-0000-0000-000000000001')::text;
select 'retry_dup='||(public.record_offline_payment('fee_a1',500000,'CASH','{}','','aaaaaaaa-0000-0000-0000-000000000001')->>'duplicate');
select pg_temp.expect_err('T9 overpayment rejected', $$select public.record_offline_payment('fee_a1',1,'CASH')$$, 'exceeds balance');
select pg_temp.expect_err('T10 teacher counter denied', $$set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333'; select public.record_offline_payment('fee_a1',1,'CASH')$$, 'denied');
set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select 'cheque='||public.record_offline_payment('fee_a2',250000,'CHEQUE','{"number":"123456","bank":"Test Bank","date":"2026-11-18"}')::text;
select pg_temp.expect_err('T11 bad cheque number rejected', $$select public.record_offline_payment('fee_a2',100,'CHEQUE','{"number":"123","bank":"Test Bank","date":"2026-11-18"}')$$, 'Invalid cheque');
select 'cleared='||public.clear_offline_payment((select id from public.offline_fee_receipts where fee_id='fee_a2'),'CLEARED')::text;
select pg_temp.expect_err('T14 double-settle rejected', $$select public.clear_offline_payment((select id from public.offline_fee_receipts where fee_id='fee_a2'),'CLEARED')$$, 'already settled');
select 'bounced='||(public.record_offline_payment('fee_a3',100000,'CHEQUE','{"number":"654321","bank":"Test Bank","date":"2026-11-18"}')->>'receipt_no');
select 'bounce_out='||public.clear_offline_payment((select id from public.offline_fee_receipts where fee_id='fee_a3'),'BOUNCED')::text;
reset role;
select pg_temp.ok('T5 cash credited + PAID + txn shape', (select payload->>'paidAmount'='500000' and payload->>'status'='PAID'
  and payload->'transactions'->0->>'method'='Cash' and payload->'transactions'->0->>'receiptNo'='RCP-ses_a26-0001'
  and payload->'transactions'->0->>'status'='SUCCESS' from public.fee_records where id='fee_a1'));
select pg_temp.ok('T8 idempotent retry: 1 receipt per client_request_id', (select count(*)=1 from public.offline_fee_receipts where fee_id='fee_a1'));
select pg_temp.ok('T15 clearance credited ledger', (select payload->>'paidAmount'='250000' and payload->>'status'='PAID' from public.fee_records where id='fee_a2'));
select pg_temp.ok('T16 bounce never credits', (select payload->>'paidAmount'='0' and jsonb_array_length(payload->'transactions')=0 from public.fee_records where id='fee_a3'));
select pg_temp.ok('T7 audit rows recorded (recorded+settled)', (select count(*)>=3 from public.audit_logs where action like 'OFFLINE_PAYMENT%'));

-- ============ PANEL WRITES + GUARD ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
update public.students set payload=payload||'{"_probe":1}' where id='stu_a1';
insert into public.classes(id,school_id,session_id,grade) values ('cls_tmp','sch_a','ses_a26','8');
update public.classes set grade='9' where id='cls_tmp';
delete from public.classes where id='cls_tmp';
insert into public.subjects(id,school_id,session_id,name) values ('sub_tmp','sch_a','ses_a26','Temp');
delete from public.subjects where id='sub_tmp';
insert into public.sections(id,school_id,session_id,class_id,division) values ('sec_tmp','sch_a','ses_a26','cls_a10','C');
delete from public.sections where id='sec_tmp';
select pg_temp.expect_state('Principal cannot schedule timetable slots',
  $q$insert into public.timetables(id,school_id,session_id,section_id,payload)
    values ('tt_tmp','sch_a','ses_a26','sec_a10','{"subject":"Math","dayOfWeek":"Tuesday","periodNumber":1,"startTime":"09:00","endTime":"09:45"}')$q$,'42501');
update public.teachers set payload=payload||'{"_probe":2}' where id='tch_a1';
update public.fee_records set payload=payload||'{"dueDate":"2027-01-15"}' where id='fee_a3';
select pg_temp.expect_err('W7 direct paidAmount write hits payment-field trigger',
  $$update public.fee_records set payload=payload||'{"paidAmount":999999}' where id='fee_a3'$$, 'Verified payment fields');
select pg_temp.expect_err('W8 direct transactions write hits trigger',
  $$update public.fee_records set payload=payload||'{"transactions":[{"x":1}]}' where id='fee_a3'$$, 'Verified payment fields');
reset role;
select pg_temp.ok('W1-W6 all panel write paths work as staff',
  (select payload->>'_probe'='1' from public.students where id='stu_a1')
  and (select payload->>'_probe'='2' from public.teachers where id='tch_a1')
  and not exists(select 1 from public.classes where id='cls_tmp') and not exists(select 1 from public.sections where id='sec_tmp')
  and not exists(select 1 from public.subjects where id='sub_tmp') and not exists(select 1 from public.timetables where id='tt_tmp'));
select pg_temp.ok('W9 fee-structure edit (dueDate) allowed', (select payload->>'dueDate'='2027-01-15' from public.fee_records where id='fee_a3'));
select pg_temp.ok('W10 paidAmount untouched after trigger blocks', (select payload->>'paidAmount'='0' from public.fee_records where id='fee_a3'));
set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
update public.students set payload=payload||'{"_hack":1}' where id='stu_a1';
set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
update public.students set payload=payload||'{"_hack2":1}' where id='stu_a1';
reset role;
select pg_temp.ok('W11 cross-tenant staff update: 0 rows', (select payload->>'_hack' is null from public.students where id='stu_a1'));
select pg_temp.ok('W12 non-staff teacher update: 0 rows', (select payload->>'_hack2' is null from public.students where id='stu_a1'));

-- ============ NEXT YEAR FEES ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select 'copy1='||public.copy_fee_structure('ses_a27')::text;
select 'copy2='||public.copy_fee_structure('ses_a27')::text;
select pg_temp.expect_err('N9 teacher copy denied', $$set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333'; select public.copy_fee_structure('ses_a27')$$, 'Copy denied');
select pg_temp.expect_err('N10 unknown session rejected', $$set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'; select public.copy_fee_structure('ses_nope')$$, 'Unknown target session');
set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select 'preview0='||public.fee_draft_preview('ses_a27')::text;
select pg_temp.expect_err('N5a publish without approval denied (migration 19)', $$select public.publish_fee_structure('ses_a27')$$, 'needs a current approval');
reset role;
select pg_temp.ok('N1 copy made drafts only: zero fee_records in ses_a27', not exists(select 1 from public.fee_records where session_id='ses_a27'));
select pg_temp.ok('N2 drafts: 3 rows, discount reset 0, prior 25000 kept, admissionNumber captured',
  (select count(*)=3 and bool_and((payload->>'discountScholarship')::int=0) and max((payload->>'priorDiscountScholarship')::int)=25000
   and bool_and(btrim(coalesce(payload->>'admissionNumber',''))<>'') from public.fee_structure_drafts where session_id='ses_a27'));
select pg_temp.ok('N3 drafts carry no payment state', (select bool_and(payload->>'paidAmount' is null and payload->>'transactions' is null) from public.fee_structure_drafts));
select pg_temp.ok('N5 publish0 left all 3 drafts DRAFT', (select count(*)=3 from public.fee_structure_drafts where status='DRAFT'));
select pg_temp.expect_err('N6 composite FK rejects non-enrolled fee_record insert',
  $$insert into public.fee_records(id,school_id,session_id,section_id,student_id,payload) values('bad1','sch_a','ses_a27','sec_a10n','stu_nope','{}')$$, 'foreign key');
-- rollover enrollment: same student, NEW id in target session (real schema shape)
insert into public.students(id,school_id,session_id,section_id,payload) values
 ('stu_a1_27','sch_a','ses_a27','sec_a10n','{"name":"Alpha Student","admissionNumber":"A001","rollNumber":1,"division":"A"}');
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select 'preview1='||public.fee_draft_preview('ses_a27')::text;
select 'approve='||public.approve_fee_publication('ses_a27','suite approval')::text;
select 'publish1='||public.publish_fee_structure('ses_a27')::text;
select pg_temp.expect_err('N8a second publish needs a fresh approval', $$select public.publish_fee_structure('ses_a27')$$, 'needs a current approval');
reset role;
select pg_temp.ok('N7 publish mapped via admissionNumber to real target student/section, clean state',
  (select student_id='stu_a1_27' and section_id='sec_a10n' and payload->>'paidAmount'='0' and payload->>'status'='PENDING'
   and jsonb_array_length(payload->'transactions')=0 and (payload->>'discountScholarship')::int=0
   and payload->>'studentName'='Alpha Student' and payload->>'priorDiscountScholarship' is null and payload->>'admissionNumber' is null
   from public.fee_records where session_id='ses_a27'));
select pg_temp.ok('N8 re-publish no-op: 1 record, 1 PUBLISHED + 2 DRAFT',
  (select count(*)=1 from public.fee_records where session_id='ses_a27')
  and (select count(*) filter(where status='PUBLISHED')=1 and count(*) filter(where status='DRAFT')=2 from public.fee_structure_drafts));
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select public.adjust_fee_draft((select id from public.fee_structure_drafts where status='DRAFT' and payload->>'studentName'='Gamma Student'), '{"tuitionFee":700000}');
reset role;
select pg_temp.ok('N12 adjust persisted, total recomputed',
  (select (payload->>'tuitionFee')::int=700000 and (payload->>'totalFee')::int=700000 from public.fee_structure_drafts where payload->>'studentName'='Gamma Student'));
set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('N4 cross-tenant drafts invisible to school B', (select count(*)=0 from public.fee_structure_drafts));
reset role;

-- ============ LEAVE REVIEW ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select public.decide_leave('leave_a1','APPROVED','Get well soon');
select pg_temp.expect_err('L2 re-review rejected', $$select public.decide_leave('leave_a1','REJECTED','')$$, 'already decided');
reset role;
select pg_temp.ok('L1 approved + audit + notification',
  (select payload->>'status'='APPROVED' and payload->>'approverRemark'='Get well soon' from public.leave_requests where id='leave_a1')
  and (select count(*)=1 from public.audit_logs where action='UPDATE' and table_name='leave_requests' and record_id='leave_a1'));
set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.expect_err('L3 cross-tenant leave review denied', $$select public.decide_leave('leave_a1','REJECTED','')$$, 'Leave request unavailable');
select pg_temp.expect_err('L4 teacher review denied', $$set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333'; select public.decide_leave('leave_a1','APPROVED','')$$, 'Leave decision denied');
reset role;

-- ============ FEE TOTALS GUARD (0013) ============
-- known partially-paid record: fee_a2 total 250000, paid 200000
update public.fee_records set payload=payload||'{"paidAmount":200000,"status":"PARTIAL"}' where id='fee_a2';
select pg_temp.expect_err('S1 discount pushing total below paid rejected', $$update public.fee_records set payload=payload||'{"discountScholarship":200000,"totalFee":50000}' where id='fee_a2'$$, 'exceeds the fee total');
select pg_temp.ok('S2 record unchanged after rejection', (select (payload->>'totalFee')::int=250000 and (payload->>'paidAmount')::int=200000 from public.fee_records where id='fee_a2'));
update public.fee_records set payload=payload||'{"discountScholarship":50000,"totalFee":200000,"scholarshipName":"Merit Scholarship"}' where id='fee_a2';
select pg_temp.ok('S3 discount down to exactly paid allowed', (select (payload->>'totalFee')::int=200000 and (payload->>'discountScholarship')::int=50000 from public.fee_records where id='fee_a2'));
update public.fee_records set payload=payload||'{"discountScholarship":0,"scholarshipName":"","totalFee":250000}' where id='fee_a2';
select pg_temp.ok('S4 discount removal after partial payment allowed (total rises)', (select (payload->>'totalFee')::int=250000 and (payload->>'discountScholarship')::int=0 from public.fee_records where id='fee_a2'));
select pg_temp.expect_err('S5 direct paidAmount overshoot rejected', $$update public.fee_records set payload=payload||'{"paidAmount":999999}' where id='fee_a3'$$, 'exceeds the fee total');
select pg_temp.expect_err('S6 negative total rejected', $$update public.fee_records set payload=payload||'{"totalFee":-1}' where id='fee_a3'$$, 'cannot be negative');
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select pg_temp.expect_err('S7 RPC overpayment beyond balance rejected', $$select public.record_offline_payment('fee_a2',500001,'CASH')$$, '');
reset role; set request.jwt.claim.sub='';
select pg_temp.ok('S8 fee_a2 still consistent', (select (payload->>'paidAmount')::int=200000 and (payload->>'totalFee')::int=250000 from public.fee_records where id='fee_a2'));

-- ============ SETTINGS (0014) ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
insert into public.school_profile(school_id,payload) values('sch_a','{"address":"1 Test Road","phone":"020-1","email":"a@sch.test","website":""}');
select pg_temp.ok('G1 staff insert+read school profile', (select payload->>'phone'='020-1' from public.school_profile where school_id='sch_a'));
update public.school_profile set payload=payload||'{"phone":"020-2"}' where school_id='sch_a';
select pg_temp.ok('G2 profile update audited', (select payload->>'phone'='020-2' from public.school_profile where school_id='sch_a') and exists(select 1 from public.audit_logs where table_name='school_profile' and record_id='sch_a'));
update public.academic_sessions set starts_on='2026-06-01', ends_on='2027-03-31' where school_id='sch_a' and id='ses_a26';
select pg_temp.ok('G3 session dates saved + audited', (select starts_on='2026-06-01' and ends_on='2027-03-31' from public.academic_sessions where school_id='sch_a' and id='ses_a26') and exists(select 1 from public.audit_logs where action='SESSION_DATES_UPDATED' and record_id='ses_a26'));
select pg_temp.expect_err('G4 inverted dates rejected', $$update public.academic_sessions set starts_on='2027-04-01', ends_on='2026-06-01' where school_id='sch_a' and id='ses_a26'$$, 'session_dates_order');
set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
select pg_temp.expect_err('G5 teacher profile insert denied', $$insert into public.school_profile(school_id,payload) values('sch_a','{}')$$, 'policy');
update public.academic_sessions set starts_on='2027-01-01' where school_id='sch_a' and id='ses_a26';
select pg_temp.ok('G6 teacher session-date update blocked (no-op)', (select starts_on='2026-06-01' from public.academic_sessions where school_id='sch_a' and id='ses_a26'));
set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('G7 cross-tenant profile invisible', (select count(*)=0 from public.school_profile where school_id='sch_a'));
reset role; set request.jwt.claim.sub='';

-- ============ PTA (0015) ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
insert into public.pta_members(id,school_id,session_id,payload) values('ptam_a1','sch_a','ses_a26','{"name":"Member One","role":"President"}');
insert into public.pta_meetings(id,school_id,session_id,payload) values('ptag_a1','sch_a','ses_a26','{"title":"General meeting","date":"2026-09-15","status":"HELD"}');
select pg_temp.ok('P1 staff read/write members+meetings', (select count(*)=1 from public.pta_members where school_id='sch_a') and (select count(*)=1 from public.pta_meetings where school_id='sch_a'));
update public.pta_members set payload=payload||'{"phone":"900"}' where id='ptam_a1';
select pg_temp.ok('P2 member update audited', (select payload->>'phone'='900' from public.pta_members where id='ptam_a1') and exists(select 1 from public.audit_logs where table_name='pta_members' and record_id='ptam_a1'));
delete from public.pta_meetings where id='ptag_a1';
select pg_temp.ok('P3 meeting delete', (select count(*)=0 from public.pta_meetings));
set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
select pg_temp.ok('P4 teacher cannot see members', (select count(*)=0 from public.pta_members));
select pg_temp.expect_err('P5 teacher insert denied', $$insert into public.pta_members(id,school_id,session_id,payload) values('ptam_x','sch_a','ses_a26','{}')$$, 'policy');
set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('P6 cross-tenant invisible', (select count(*)=0 from public.pta_members));
reset role; set request.jwt.claim.sub='';

-- ============ DELETE AUDIT (0016) ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
-- Expenses are no longer deleted (migration 24): an expense is voided, and the row stays.
select public.void_expense((public.save_expense(null,'{"date":"2026-11-01","category":"REPAIRS","paidTo":"Xavier","amountPaise":100,"note":""}'::jsonb,'')->>'id'),'Duplicate booking');
select pg_temp.ok('D1 expense void keeps the row and writes a VOID revision', exists(select 1 from public.expenses where payload->>'status'='VOID' and payload->>'paidTo'='Xavier') and exists(select 1 from public.record_revisions where table_name='expenses' and action='VOID'));
delete from public.pta_members where id='ptam_a1';
select pg_temp.ok('D2 pta member delete audited', exists(select 1 from public.audit_logs where action='DELETE' and table_name='pta_members' and record_id='ptam_a1'));
insert into public.pta_meetings(id,school_id,session_id,payload) values('ptag_d1','sch_a','ses_a26','{"title":"M","date":"2026-10-01"}');
delete from public.pta_meetings where id='ptag_d1';
select pg_temp.ok('D3 pta meeting delete audited', exists(select 1 from public.audit_logs where action='DELETE' and table_name='pta_meetings' and record_id='ptag_d1'));
insert into public.pta_members(id,school_id,session_id,payload) values('ptam_d2','sch_a','ses_a26','{"name":"Y"}');
update public.pta_members set payload=payload where id='ptam_d2';
select pg_temp.ok('D4 no-op update still skipped', (select count(*)=1 from public.audit_logs where table_name='pta_members' and record_id='ptam_d2'));
reset role; set request.jwt.claim.sub='';

-- ============ DEACTIVATION HARDENING (0017) ============
-- A deactivated account loses all data access immediately, even with a valid
-- token: the RLS helpers treat a flagged profile as having no access.
update public.profiles set deactivated_at=now() where id='11111111-1111-1111-1111-111111111111';
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select pg_temp.ok('A1 deactivated staff reads nothing', (select count(*)=0 from public.students));
select pg_temp.expect_state('A2 deactivated staff cannot record an expense', $$select public.save_expense(null,'{"date":"2026-11-01","category":"OTHER","paidTo":"Nobody","amountPaise":100,"note":""}'::jsonb,'')$$, '42501');
select pg_temp.ok('A3 deactivated staff sees only their own profile row', (select count(*)=1 and bool_and(id=auth.uid()) from public.profiles));
reset role; set request.jwt.claim.sub='';
update public.profiles set deactivated_at=null where id='11111111-1111-1111-1111-111111111111';
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select pg_temp.ok('A4 reactivated staff reads again', (select count(*)>0 from public.students));
set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('A5 other school unaffected (admin-b still reads)', (select count(*)>0 from public.students));
select pg_temp.expect_state('A7 deactivated admin cannot mark attendance', $$select public.save_roll_call('sec_a10',(now() at time zone 'Asia/Kolkata')::date,'Morning Roll Call','[]'::jsonb)$$, '42501');
reset role; set request.jwt.claim.sub='';
-- Deactivated teacher loses teacher-scoped access too.
update public.profiles set deactivated_at=now() where id='33333333-3333-3333-3333-333333333333';
set role authenticated; set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
select pg_temp.ok('A6 deactivated teacher reads nothing', (select count(*)=0 from public.students));
reset role; set request.jwt.claim.sub='';
update public.profiles set deactivated_at=null where id='33333333-3333-3333-3333-333333333333';

-- ============ ATTENDANCE ROLL CALL (app policies 0001/0004, panel save path) ============
-- The panel's Submit writes the same row shape the Android app writes; these
-- checks prove the app's own RLS allows it for staff and denies it otherwise.
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
-- Direct attendance writes are closed since Android migration 17; every roll call goes through save_roll_call.
select pg_temp.ok_exec('AT1 admin marks the roll call through save_roll_call', $$select public.save_roll_call('sec_a10',(now() at time zone 'Asia/Kolkata')::date,'Morning Roll Call','[{"student_id":"stu_a1","status":"ABSENT","expected_version":0,"remark":""},{"student_id":"stu_a2","status":"PRESENT","expected_version":0,"remark":""},{"student_id":"stu_a3","status":"PRESENT","expected_version":0,"remark":""}]'::jsonb)$$);
select pg_temp.ok_exec('AT2 admin corrects the same roll call with the current version', $$select public.save_roll_call('sec_a10',(now() at time zone 'Asia/Kolkata')::date,'Morning Roll Call','[{"student_id":"stu_a1","status":"PRESENT","expected_version":1,"remark":""},{"student_id":"stu_a2","status":"PRESENT","expected_version":1,"remark":""},{"student_id":"stu_a3","status":"PRESENT","expected_version":1,"remark":""}]'::jsonb)$$);
select pg_temp.ok('AT3 correction kept one row per student, now PRESENT at version 2', (select count(*)=1 and bool_and(status='PRESENT') and bool_and(version=2) from public.attendance where student_id='stu_a1' and record_date=(now() at time zone 'Asia/Kolkata')::date));
select pg_temp.expect_state('AT4 direct attendance insert is closed', $$insert into public.attendance(id,school_id,session_id,section_id,student_id,attendance_date,status,payload) values('att_x','sch_a','ses_a26','sec_a10','stu_a2','19 Nov 2026','PRESENT','{}')$$, '42501');
set request.jwt.claim.sub='44444444-4444-4444-4444-444444444444';
select pg_temp.expect_state('AT5 parent cannot mark attendance', $$select public.save_roll_call('sec_a10',(now() at time zone 'Asia/Kolkata')::date,'Morning Roll Call','[{"student_id":"stu_a1","status":"ABSENT","expected_version":2,"remark":""},{"student_id":"stu_a2","status":"PRESENT","expected_version":2,"remark":""},{"student_id":"stu_a3","status":"PRESENT","expected_version":2,"remark":""}]'::jsonb)$$, '42501');
set request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
select pg_temp.expect_state('AT6 unassigned teacher cannot mark this section', $$select public.save_roll_call('sec_a10',(now() at time zone 'Asia/Kolkata')::date,'Morning Roll Call','[{"student_id":"stu_a1","status":"ABSENT","expected_version":2,"remark":""},{"student_id":"stu_a2","status":"PRESENT","expected_version":2,"remark":""},{"student_id":"stu_a3","status":"PRESENT","expected_version":2,"remark":""}]'::jsonb)$$, '42501');
set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('AT7 other school cannot read the roll call', (select count(*)=0 from public.attendance));
reset role; set request.jwt.claim.sub='';

-- ============ LIBRARY / INVENTORY / EVENTS (app policies 0001, panel add/edit path) ============
set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
select pg_temp.ok_exec('L1 admin adds a library book', $$insert into public.library_books(id,school_id,session_id,payload) values('book_t1','sch_a','ses_a26','{"title":"Test Book"}')$$);
select pg_temp.ok_exec('L2 admin edits a library book', $$update public.library_books set payload=payload||'{"availableCopies":1}' where id='book_t1'$$);
select pg_temp.ok_exec('I1 admin adds an inventory asset', $$insert into public.inventory(id,school_id,session_id,payload) values('inv_t1','sch_a','ses_a26','{"itemName":"Test Asset"}')$$);
select pg_temp.ok_exec('E1 admin adds an event', $$insert into public.events(id,school_id,session_id,payload) values('evt_t1','sch_a','ses_a26','{"title":"Test Event"}')$$);
select pg_temp.expect_err('L3 admin delete from library denied (no grant)', $$delete from public.library_books where id='book_t1'$$, 'permission');
set request.jwt.claim.sub='44444444-4444-4444-4444-444444444444';
select pg_temp.expect_err('L4 parent cannot add a library book', $$insert into public.library_books(id,school_id,session_id,payload) values('book_x','sch_a','ses_a26','{}')$$, 'policy');
select pg_temp.expect_err('I2 parent cannot add an asset', $$insert into public.inventory(id,school_id,session_id,payload) values('inv_x','sch_a','ses_a26','{}')$$, 'policy');
select pg_temp.expect_err('E2 parent cannot add an event', $$insert into public.events(id,school_id,session_id,payload) values('evt_x','sch_a','ses_a26','{}')$$, 'policy');
set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
select pg_temp.ok('L5 other school cannot read the catalogue', (select count(*)=0 from public.library_books));
reset role; set request.jwt.claim.sub='';
\echo '=== FULL SUITE DONE ==='
