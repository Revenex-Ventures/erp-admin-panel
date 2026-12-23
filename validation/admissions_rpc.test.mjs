// Admissions workflow (migration 21). Run: node validation/admissions_rpc.test.mjs
// Covers access control, validation, optimistic locking, status machine,
// allocation and capacity policy, all-or-nothing finalize, admission numbers,
// documents and tenant isolation. Single connection: parallel finalize is
// serialized by the counter row lock but is not exercised concurrently here.
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const ADMIN = IDS.admin;
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params = []) => (await q(sql, params))[0];
const call = async (uid, sql, params = []) => (await asUser(uid, sql, params))[0];

// ---- fixtures: a class with two sections, another class, a second tenant
const X_ADMIN = '00000000-0000-0000-0000-0000000000f1';
await db.query(`insert into auth.users(id,email) values ($1,'x-admin@test')`, [X_ADMIN]);
await db.query(`insert into public.schools(id,name) values ('sch_x','School X')`);
await db.query(`insert into public.academic_sessions(id,school_id,name) values ('ses_x','sch_x','2026')`);
await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,'sch_x','ses_x','ADMIN','X Admin','x-admin@test')`, [X_ADMIN]);
await db.query(`insert into public.classes(id,school_id,session_id,grade) values ('x_c1','sch_x','ses_x','10')`);
await db.query(`insert into public.sections(id,school_id,session_id,class_id,division) values ('x_s1','sch_x','ses_x','x_c1','A')`);

await db.query(`insert into public.classes(id,school_id,session_id,grade) values ('adm_c7',$1,$2,'7'),('adm_c8',$1,$2,'8')`, [SCHOOL, SESSION]);
await db.query(`insert into public.sections(id,school_id,session_id,class_id,division) values
  ('adm_s7a',$1,$2,'adm_c7','A'),('adm_s7b',$1,$2,'adm_c7','B'),('adm_s8a',$1,$2,'adm_c8','A')`, [SCHOOL, SESSION]);

const good = (name = 'Ananya Verma', extra = {}) => ({
  applicant: { name, dob: '2015-04-12', gender: 'Female', bloodGroup: 'B+', address: '12 Lake Road' },
  guardians: [{ relation: 'Father', name: 'Vikram Verma', phone: '+91 98000 11122', email: 'vikram@example.com' }],
  previous_school: { name: 'Little Stars', lastClass: '6' },
  requested_class_id: 'adm_c7', ...extra,
});
const create = (payload, uid = ADMIN) => call(uid, `select public.create_admission_application($1::jsonb) as r`, [JSON.stringify(payload)]).then((x) => x.r);
const submit = (id, v) => call(ADMIN, `select public.submit_admission_application($1,$2) as r`, [id, v]).then((x) => x.r);
const review = (id, st, remark, sec, v) => call(ADMIN, `select public.review_admission_application($1,$2,$3,$4,$5) as r`, [id, st, remark, sec, v]).then((x) => x.r);
const allocate = (id, sec, v) => call(ADMIN, `select public.allocate_admission_section($1,$2,$3) as r`, [id, sec, v]).then((x) => x.r);
const finalize = (id, fee, parents, v) => call(ADMIN, `select public.finalize_admission($1,$2,$3::uuid[],$4) as r`, [id, fee, parents, v]).then((x) => x.r);

// ---- 1. access control
await rejectsWith(create(good(), IDS.teacher), '42501', 'teacher cannot create an application');
await rejectsWith(create(good(), IDS.parent), '42501', 'parent cannot create an application');
await db.query('update public.profiles set deactivated_at=now() where id=$1', [ADMIN]);
await rejectsWith(create(good()), '42501', 'deactivated admin cannot create an application');
await db.query('update public.profiles set deactivated_at=null where id=$1', [ADMIN]);
await rejectsWith(asUser(ADMIN, `insert into public.admission_applications(school_id,session_id,created_by) values ('${SCHOOL}','${SESSION}','${ADMIN}')`), '42501', 'direct table insert is denied');
await rejectsWith(asUser(ADMIN, `select * from public.admission_counters`), '42501', 'counter table is not readable by clients');

// ---- 2. validation
const bad = [
  [{}, 'missing applicant'],
  [{ applicant: { name: 'Al' } }, 'short name'],
  [{ applicant: { name: 'Valid Name', dob: '12/04/2015' } }, 'bad dob format'],
  [{ applicant: { name: 'Valid Name', dob: '2015-02-31' } }, 'impossible dob'],
  [{ applicant: { name: 'Valid Name', dob: '2999-01-01' } }, 'future dob'],
  [{ applicant: { name: 'Valid Name', gender: 'robot' } }, 'bad gender'],
  [{ applicant: { name: 'Valid Name', aadhaar: '1' } }, 'unknown applicant field'],
  [{ applicant: { name: 'Valid Name' }, status: 'ENROLLED' }, 'unknown top-level field'],
  [{ applicant: { name: 'Valid Name' }, guardians: [{ relation: 'Uncle', name: 'Some One', phone: '9800011122' }] }, 'bad relation'],
  [{ applicant: { name: 'Valid Name' }, guardians: [{ relation: 'Father', name: 'Some One', phone: 'abc' }] }, 'bad phone'],
  [{ applicant: { name: 'Valid Name' }, guardians: [{ relation: 'Father', name: 'Some One', phone: '9800011122', email: 'nope' }] }, 'bad email'],
  [{ applicant: { name: 'Valid Name' }, requested_class_id: 'x_c1' }, 'class of another school'],
  [{ applicant: { name: 'Valid Name' }, remarks: 'x'.repeat(1001) }, 'remarks too long'],
  [{ applicant: { name: 'Valid Name', address: 12 } }, 'non-text address'],
];
for (const [payload, label] of bad) await rejectsWith(create(payload), '23514', `rejects ${label}`);

// ---- 3. create, audit, history
const app1 = await create(good());
check(app1.status === 'DRAFT' && app1.version === 1 && app1.school_id === SCHOOL && app1.session_id === SESSION, 'create returns a DRAFT at version 1 in the caller scope');
check((await q(`select 1 from public.admission_status_events where application_id=$1`, [app1.id])).length === 1, 'creation recorded in history');
check((await q(`select 1 from public.audit_logs where table_name='admission_applications' and record_id=$1 and action='INSERT'`, [app1.id])).length === 1, 'creation recorded in audit_logs');
check((await asUser(IDS.teacher, `select id from public.admission_applications`)).length === 0, 'teacher reads no applications');
check((await asUser(X_ADMIN, `select id from public.admission_applications`)).length === 0, "another school's admin reads no applications");
check((await asUser(ADMIN, `select id from public.admission_applications`)).length === 1, 'admin reads the application');

// ---- 4. duplicate warning
const dups = (await call(ADMIN, `select public.find_admission_duplicates('ananya verma','2015-04-12','') as r`)).r;
check(dups.length === 1 && dups[0].kind === 'application', 'duplicate search finds the same name and date of birth');
const noDup = (await call(ADMIN, `select public.find_admission_duplicates('Ananya Verma','1999-01-01','') as r`)).r;
check(noDup.length === 0, 'same name with a different date of birth and no phone is not a duplicate');
const phoneDup = (await call(ADMIN, `select public.find_admission_duplicates('Ananya Verma','','098000 11122') as r`)).r;
check(phoneDup.length === 0, 'phone match uses digits only (country code difference is not a match)');
const phoneDup2 = (await call(ADMIN, `select public.find_admission_duplicates('Ananya Verma','','+91-98000-11122') as r`)).r;
check(phoneDup2.length === 1, 'phone match ignores spaces and punctuation');

// ---- 5. update and optimistic locking
await rejectsWith(call(ADMIN, `select public.update_admission_application($1,$2::jsonb,$3)`, [app1.id, JSON.stringify({ remarks: 'stale' }), 7]), 'PT409', 'stale version returns a non-retrying HTTP conflict');
const upd = (await call(ADMIN, `select public.update_admission_application($1,$2::jsonb,$3) as r`, [app1.id, JSON.stringify({ remarks: 'Sibling in school' }), 1])).r;
check(upd.version === 2 && upd.remarks === 'Sibling in school' && upd.applicant.name === 'Ananya Verma', 'partial update keeps other fields and bumps the version');

// ---- 6. submit rules
const thin = await create({ applicant: { name: 'Thin Draft' } });
await rejectsWith(submit(thin.id, 1), '23514', 'incomplete draft cannot be submitted');
const err = await call(ADMIN, `select public.submit_admission_application($1,1)`, [thin.id]).catch((e) => e.message);
check(/date of birth/.test(err) && /requested class/.test(err) && /guardian/.test(err), 'submit error lists what is missing');
await db.query(`insert into public.school_profile(school_id,payload) values ($1,'{"policy":{"photoRequired":true,"domicileMode":"REQUIRED","admissionPrefix":"RV"}}') on conflict (school_id) do update set payload=excluded.payload`, [SCHOOL]);
await rejectsWith(submit(app1.id, 2), '23514', 'policy: photo and domicile are enforced when the school requires them');
// attach a photo through the RPC
const fid = '44444444-aaaa-bbbb-cccc-000000000001';
await db.query(`insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes,inspected_at) values ($1,$2,$3,$4,$5,'photo.jpg','image/jpeg',500,now())`, [fid, SCHOOL, SESSION, ADMIN, `${SCHOOL}/${SESSION}/${ADMIN}/${fid}`]);
const xfid = '55555555-aaaa-bbbb-cccc-000000000001';
await db.query(`insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes,inspected_at) values ($1,'sch_x','ses_x',$2,$3,'x.jpg','image/jpeg',500,now())`, [xfid, X_ADMIN, `sch_x/ses_x/${X_ADMIN}/${xfid}`]);
await rejectsWith(call(ADMIN, `select public.attach_admission_document($1,$2,'PHOTO')`, [app1.id, xfid]), '23514', "another school's file cannot be attached");
const rawId = '66666666-aaaa-bbbb-cccc-000000000001';
await db.query(`insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes) values ($1,$2,$3,$4,$5,'raw.pdf','application/pdf',500)`, [rawId, SCHOOL, SESSION, ADMIN, `${SCHOOL}/${SESSION}/${ADMIN}/${rawId}`]);
await rejectsWith(call(ADMIN, `select public.attach_admission_document($1,$2,'OTHER')`, [app1.id, rawId]), '23514', 'an upload that has not passed the format check cannot be attached');
await rejectsWith(call(ADMIN, `select public.attach_admission_document($1,$2,'SELFIE')`, [app1.id, fid]), '23514', 'unknown document category is rejected');
const doc = (await call(ADMIN, `select public.attach_admission_document($1,$2,'PHOTO') as r`, [app1.id, fid])).r;
check(doc.category === 'PHOTO', 'photo attached');
await rejectsWith(call(X_ADMIN, `select public.detach_admission_document($1)`, [doc.id]), 'P0002', "another school's admin cannot detach the document");
await rejectsWith(submit(app1.id, 2), '23514', 'domicile state is still missing');
await call(ADMIN, `select public.update_admission_application($1,$2::jsonb,2)`, [app1.id, JSON.stringify({ domicile: { state: 'Maharashtra' } })]);
const sub = await submit(app1.id, 3);
check(sub.status === 'SUBMITTED' && sub.submitted_at && sub.version === 4, 'complete application is submitted');
await rejectsWith(submit(app1.id, 4), '23514', 'a submitted application cannot be submitted again');

// ---- 7. review state machine
await rejectsWith(review(thin.id, 'APPROVED', '', null, 1), '23514', 'a draft cannot be approved');
await rejectsWith(review(app1.id, 'REJECTED', '', null, 4), '23514', 'rejection needs a reason');
await rejectsWith(review(app1.id, 'ENROLLED', 'x', null, 4), '23514', 'ENROLLED cannot be set through review');
await rejectsWith(call(X_ADMIN, `select public.review_admission_application($1,'APPROVED','',null,4)`, [app1.id]), 'P0002', "another school's admin cannot review it");
await rejectsWith(call(IDS.teacher, `select public.review_admission_application($1,'APPROVED','',null,4)`, [app1.id]), '42501', 'teacher cannot review');
const ur = await review(app1.id, 'UNDER_REVIEW', 'Documents being checked', null, 4);
check(ur.status === 'UNDER_REVIEW' && ur.reviewed_by === ADMIN, 'moved to UNDER_REVIEW with reviewer recorded');
const wl = await review(app1.id, 'WAITLISTED', 'No seat yet', null, ur.version);
check(wl.status === 'WAITLISTED', 'moved to WAITLISTED');
// ---- 8. allocation and capacity
await rejectsWith(allocate(app1.id, 'adm_s7a', wl.version), '23514', 'only an approved application can be allocated');
const ap = await review(app1.id, 'APPROVED', 'Seat available', null, wl.version);
check(ap.status === 'APPROVED' && ap.allocated_section_id === null, 'APPROVED without a section yet');
await rejectsWith(allocate(app1.id, 'adm_s8a', ap.version), '23514', 'section of a different class than requested is refused');
await rejectsWith(allocate(app1.id, 'x_s1', ap.version), '23514', "another school's section is refused");
await rejectsWith(allocate(app1.id, 'nope', ap.version), '23514', 'unknown section is refused');
await rejectsWith(finalize(app1.id, 0, [], ap.version), '23514', 'cannot enroll before a section is allocated');
const al = await allocate(app1.id, 'adm_s7a', ap.version);
check(al.allocated_section_id === 'adm_s7a' && al.allocation.overCapacity === false, 'section allocated, no capacity limit by default');

// capacity: WARN does not block, ENFORCE does
await db.query(`insert into public.school_profile(school_id,payload) values ($1,'{"policy":{"sectionCapacity":1,"capacityMode":"WARN","admissionPrefix":"RV"}}') on conflict (school_id) do update set payload=excluded.payload`, [SCHOOL]);
const other = await create(good('Capacity Probe'));
await submit(other.id, 1);
let o = await review(other.id, 'APPROVED', 'ok', 'adm_s7a', 2);
check(o.allocation.overCapacity === true && o.allocation.occupancy === 1 && o.allocated_section_id === 'adm_s7a', 'WARN: full section still allocates and reports overCapacity');
await db.query(`update public.school_profile set payload='{"policy":{"sectionCapacity":1,"capacityMode":"ENFORCE","admissionPrefix":"RV"}}' where school_id=$1`, [SCHOOL]);
const third = await create(good('Enforce Probe'));
await submit(third.id, 1);
await rejectsWith(review(third.id, 'APPROVED', 'ok', 'adm_s7a', 2), '23514', 'ENFORCE: a full section refuses the allocation');
check((await one(`select status from public.admission_applications where id=$1`, [third.id])).status === 'SUBMITTED', 'refused approval rolled back (still SUBMITTED)');
await db.query(`update public.school_profile set payload='{"policy":{"admissionPrefix":"RV"}}' where school_id=$1`, [SCHOOL]);

// ---- 9. finalize: all-or-nothing
const counterBefore = (await one(`select coalesce((select last_no from public.admission_counters where school_id=$1 and session_id=$2),0) n`, [SCHOOL, SESSION])).n;
await rejectsWith(finalize(app1.id, -5, [], al.version), '23514', 'negative fee is refused');
await rejectsWith(finalize(app1.id, 0, [IDS.teacher], al.version), '23514', 'a non-parent account cannot be linked');
const sid = 'stu_' + app1.id.replace(/-/g, '');
check((await q(`select 1 from public.students where id=$1`, [sid])).length === 0, 'failed finalize left no student behind');
check((await q(`select 1 from public.fee_records where student_id=$1`, [sid])).length === 0, 'failed finalize left no fee record behind');
check((await one(`select coalesce((select last_no from public.admission_counters where school_id=$1 and session_id=$2),0) n`, [SCHOOL, SESSION])).n === counterBefore, 'failed finalize did not consume an admission number');
const still = await one(`select status, admission_number, student_id from public.admission_applications where id=$1`, [app1.id]);
check(still.status === 'APPROVED' && still.admission_number === null && still.student_id === null, 'application is still APPROVED after a failed finalize');
await rejectsWith(finalize(app1.id, 0, [], 999), 'PT409', 'finalize with a stale version is rejected');

const done = await finalize(app1.id, 2500000, [IDS.parent], al.version);
check(done.status === 'ENROLLED' && done.admission_number === 'RV-00001' && done.student_id === sid, `finalize enrolls the student with number ${done.admission_number}`);
const st = await one(`select section_id, payload from public.students where id=$1`, [sid]);
check(st.section_id === 'adm_s7a' && st.payload.name === 'Ananya Verma' && st.payload.admissionNumber === 'RV-00001' && st.payload.classGrade === '7' && st.payload.parentName === 'Vikram Verma' && st.payload.dob === '2015-04-12',
  'student row carries the application data and the real class and division');
check(typeof st.payload.rollNumber === 'number' && st.payload.rollNumber >= 1, `roll number assigned (${st.payload.rollNumber})`);
const fee = await one(`select payload from public.fee_records where student_id=$1`, [sid]);
check(fee && fee.payload.totalFee === 2500000 && fee.payload.paidAmount === 0, 'fee record created with no payment state');
check((await q(`select 1 from public.parent_student_links where student_id=$1 and parent_id=$2`, [sid, IDS.parent])).length === 1, 'parent linked to the student');
check((await q(`select 1 from public.students where id=$1 and school_id=$2`, [sid, SCHOOL])).length === 1, 'student belongs to the admin school');
const hist = (await q(`select to_status from public.admission_status_events where application_id=$1 order by id`, [app1.id])).map((r) => r.to_status);
check(hist[0] === 'DRAFT' && hist.at(-1) === 'ENROLLED' && hist.includes('WAITLISTED') && hist.includes('UNDER_REVIEW'), `history is complete (${hist.join(' > ')})`);
await rejectsWith(finalize(app1.id, 0, [], done.version), '23514', 'an enrolled application cannot be enrolled twice');
await rejectsWith(review(app1.id, 'REJECTED', 'oops', null, done.version), '23514', 'an enrolled application cannot be rejected');
await rejectsWith(call(ADMIN, `select public.update_admission_application($1,'{}'::jsonb,$2)`, [app1.id, done.version]), '23514', 'an enrolled application cannot be edited');
check((await asUser(ADMIN, `select id from public.students where id=$1`, [sid])).length === 1, 'the new student is visible to the panel');
check((await asUser(IDS.parent, `select id from public.students where id=$1`, [sid])).length === 1, 'the linked parent can see the student');
check((await asUser(X_ADMIN, `select id from public.students where id=$1`, [sid])).length === 0, "another school's admin cannot see the student");

// ---- 10. numbers: sequential, skip collisions with existing students
await db.query(`update public.admission_applications set status='SUBMITTED' where id=$1`, [other.id]);
o = await one(`select version from public.admission_applications where id=$1`, [other.id]);
await review(other.id, 'APPROVED', 'ok', 'adm_s7b', o.version);
await db.query(`insert into public.students(id,school_id,session_id,section_id,payload) values ('manual_stu',$1,$2,'adm_s7b','{"name":"Manual Entry","admissionNumber":"rv-00002","rollNumber":1}')`, [SCHOOL, SESSION]);
const v2 = (await one(`select version from public.admission_applications where id=$1`, [other.id])).version;
const d2 = await finalize(other.id, 0, [], v2);
check(d2.admission_number === 'RV-00003', `number skips one already taken by a manual enrollment (${d2.admission_number})`);
check(Number((await one(`select count(distinct lower(admission_number)) c from public.admission_applications where admission_number is not null`)).c) === 2, 'admission numbers are unique');

// ---- 11. drafts and documents
const dr = await create(good('Delete Me'));
await rejectsWith(call(X_ADMIN, `select public.delete_admission_draft($1,1)`, [dr.id]), 'P0002', "another school's admin cannot delete a draft");
await rejectsWith(call(ADMIN, `select public.delete_admission_draft($1,9)`, [dr.id]), 'PT409', 'draft delete honours the version');
await call(ADMIN, `select public.delete_admission_draft($1,1)`, [dr.id]);
check((await q(`select 1 from public.admission_applications where id=$1`, [dr.id])).length === 0, 'draft deleted');
check((await q(`select 1 from public.audit_logs where table_name='admission_applications' and record_id=$1 and action='DELETE'`, [dr.id])).length === 1, 'draft deletion is audited');
await rejectsWith(call(ADMIN, `select public.delete_admission_draft($1,$2)`, [app1.id, done.version]), '23514', 'an enrolled application cannot be deleted');
await rejectsWith(call(ADMIN, `select public.attach_admission_document($1,$2,'OTHER')`, [app1.id, fid]), '23514', 'documents cannot change on an enrolled application');
const open = await create(good('Doc Probe'));
const d3 = (await call(ADMIN, `select public.attach_admission_document($1,$2,'BIRTH_CERTIFICATE') as r`, [open.id, fid])).r;
await rejectsWith(call(ADMIN, `select public.attach_admission_document($1,$2,'BIRTH_CERTIFICATE')`, [open.id, fid]), '23505', 'the same file cannot be attached twice');
await call(ADMIN, `select public.detach_admission_document($1)`, [d3.id]);
check((await q(`select 1 from public.admission_documents where id=$1`, [d3.id])).length === 0, 'document detached');

finish('Admissions RPC test');
