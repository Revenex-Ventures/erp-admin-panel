// Multi-school negative suite. Run: node validation/multitenant_negative.test.mjs
// Two seeded schools (supabase/seed.sql). For every table that carries school_id
// and for every sensitive RPC, an admin of one school must get nothing from, and
// be unable to change, the other school's data.
import { readFile } from 'node:fs/promises';
import { bootstrap, check, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
await db.exec(await readFile('supabase/seed.sql', 'utf8'));

const A1 = 'a0000000-0000-0000-0000-000000000001'; // school_demo_01 admin
const A2 = 'b0000000-0000-0000-0000-000000000001'; // school_demo_02 admin
const T1 = 'a0000000-0000-0000-0000-000000000003'; // school 1 teacher
const T2 = 'b0000000-0000-0000-0000-000000000002'; // school 2 teacher
const P1 = 'a0000000-0000-0000-0000-000000000006'; // school 1 parent
const P2 = 'b0000000-0000-0000-0000-000000000003'; // school 2 parent
const S1 = 'school_demo_01', S2 = 'school_demo_02';
const SES1 = 'session_2026_27', SES2 = 'session_r_2026_27';

// Anything the school-1 side creates for the RPC probes below.
const app = (await asUser(A1, `select public.create_admission_application($1::jsonb) as r`, [JSON.stringify({
  applicant: { name: 'Tenant Probe', dob: '2015-01-02' }, guardians: [{ relation: 'Father', name: 'Probe Dad', phone: '9800011122' }], requested_class_id: 'cls_grade_09',
})]))[0].r;

// 1. Every table with a school_id column, read both directions.
const tables = (await db.query(`
  select c.table_name from information_schema.columns c
  join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
  where c.table_schema='public' and c.column_name='school_id' order by 1`)).rows.map((r) => r.table_name);
check(tables.length >= 30, `found ${tables.length} tenant tables to test`);
let leaks = 0, denied = 0, ownRowsSeen = 0;
async function count(uid, table, school) {
  try { return Number((await asUser(uid, `select count(*) c from public.${table} where school_id=$1`, [school]))[0].c); }
  catch (e) { if (e.code === '42501') return 'denied'; throw e; }
}
for (const t of tables) {
  for (const [uid, _own, other] of [[A1, S1, S2], [A2, S2, S1], [T1, S1, S2], [T2, S2, S1], [P1, S1, S2], [P2, S2, S1]]) {
    const theirs = await count(uid, t, other);
    if (theirs === 'denied') { denied++; continue; }
    if (theirs !== 0) { leaks++; console.error(`FAIL: ${uid} can read ${theirs} ${t} rows of ${other}`); }
  }
  const mine = await count(A1, t, S1);
  if (typeof mine === 'number' && mine > 0) ownRowsSeen++;
}
check(leaks === 0, `no role of either school reads any row of the other school (${tables.length} tables x 6 users; ${denied} table reads refused outright)`);
check(ownRowsSeen >= 15, `positive control: school 1 admin does read their own rows (${ownRowsSeen} tables non-empty)`);
for (const t of ['schools', 'academic_sessions']) {
  const col = t === 'schools' ? 'id' : 'school_id';
  const theirs = Number((await asUser(A2, `select count(*) c from public.${t} where ${col}=$1`, [S1]))[0].c);
  check(theirs === 0, `school 2 admin cannot read school 1 rows in ${t}`);
}

// 2. Direct writes across the boundary.
const sid = (await db.query(`select id from public.students where school_id=$1 limit 1`, [S1])).rows[0].id;
const upd = await asUser(A2, `update public.students set payload=payload||'{"_x":1}' where id=$1 returning id`, [sid]);
check(upd.length === 0, "school 2 admin cannot update school 1's student");
const del = await asUser(A2, `delete from public.students where id=$1 returning id`, [sid]);
check(del.length === 0, "school 2 admin cannot delete school 1's student");
async function denies(label, sql, params, codes) {
  try { await asUser(A2, sql, params); check(false, `${label}: no error raised`); }
  catch (e) { check(codes.includes(e.code), `${label} (${e.code})`); }
}
await denies('direct student insert into school 1', `insert into public.students(id,school_id,session_id,section_id,payload) values ('x_stu',$1,$2,'sec_10_a','{"name":"Intruder","admissionNumber":"X1"}')`, [S1, SES1], ['42501']);
await denies('direct fee_records insert into school 1', `insert into public.fee_records(id,school_id,session_id,section_id,student_id,payload) values ('x_fee',$1,$2,'sec_10_a',$3,'{}')`, [S1, SES1, sid], ['42501']);
await denies('direct parent link across schools', `insert into public.parent_student_links(id,school_id,session_id,parent_id,student_id) values ('x_link',$1,$2,$3,$4)`, [S1, SES1, P1, sid], ['42501']);
await denies('direct profile role change', `update public.profiles set role='ADMIN' where id=$1`, [T1], ['42501', '0']);
// A profile update that matches no visible row is not an error; confirm nothing changed.
check((await db.query(`select role from public.profiles where id=$1`, [T1])).rows[0].role === 'TEACHER', "school 1 teacher's role is unchanged");

// 3. Sensitive RPCs aimed at school 1 by a school 2 admin.
const feeId = (await db.query(`select id from public.fee_records where school_id=$1 limit 1`, [S1])).rows[0].id;
const leaveId = 'leave_priya_01';
await denies('record_offline_payment on a school 1 fee', `select public.record_offline_payment($1,1000,'CASH',null,'x',gen_random_uuid())`, [feeId], ['P0002', '42501', '23514', 'P0001']);
await denies('decide_leave on a school 1 leave', `select public.decide_leave($1,'APPROVED','x')`, [leaveId], ['P0002', '42501', '23514', 'P0001']);
await denies('enroll_student into a school 1 section', `select public.enroll_student('x_enrol','sec_10_a','{"name":"Intruder One","admissionNumber":"X2"}'::jsonb,0)`, [], ['42501']);
await denies('save_roll_call for a school 1 section', `select public.save_roll_call('sec_10_a', (now() at time zone 'Asia/Kolkata')::date, 'Morning Roll Call', '[]'::jsonb)`, [], ['42501', '23514', 'P0002']);
await denies('review of a school 1 admission application', `select public.review_admission_application($1,'APPROVED','x',null,1)`, [app.id], ['P0002']);
await denies('update of a school 1 admission application', `select public.update_admission_application($1,'{}'::jsonb,1)`, [app.id], ['P0002']);
await denies('delete of a school 1 admission draft', `select public.delete_admission_draft($1,1)`, [app.id], ['P0002']);
await denies('link school 1 student to a school 2 parent', `select public.link_parent_student($1,$2)`, [P2, sid], ['23514']);
await denies('link school 1 parent to a school 2 student', `select public.link_parent_student($1,'r_stu_isha')`, [P1], ['23514']);
await denies('approve fee publication for a school 1 session', `select public.approve_fee_publication($1,'x')`, [SES1], ['23514']);
await denies('copy fee structure into a school 1 session', `select public.copy_fee_structure($1)`, [SES1], ['23514']);
// write_notice takes no school id: it always writes into the caller's own school.
await asUser(A2, `select public.write_notice('x_notice','{"title":"Hello there","content":"Own school notice","category":"CIRCULAR"}'::jsonb,'All School',null,0)`);
const inOwn = Number((await db.query(`select count(*) c from public.notices where id='x_notice' and school_id=$1`, [S2])).rows[0].c);
check(inOwn === 1, "school 2 admin's notice lands in school 2");
const notices = Number((await db.query(`select count(*) c from public.notices where id='x_notice' and school_id=$1`, [S1])).rows[0].c);
check(notices === 0, 'and nothing was written into school 1');

// 4. Storage objects.
const fid = 'aaaaaaaa-1111-2222-3333-000000000001';
const path = `${S1}/${SES1}/${A1}/${fid}`;
await db.query(`insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes) values ($1,$2,$3,$4,$5,'a.pdf','application/pdf',10)`, [fid, S1, SES1, A1, path]);
await db.query(`insert into storage.objects(bucket_id,name) values ('erp-documents',$1)`, [path]);
check((await asUser(A2, `select 1 from storage.objects where bucket_id='erp-documents' and name=$1`, [path])).length === 0, "school 2 admin cannot see school 1's stored file");
check((await asUser(A1, `select 1 from storage.objects where bucket_id='erp-documents' and name=$1`, [path])).length === 1, 'school 1 admin can see it (positive control)');

// 5. Positive controls for the RPCs, so the denials above are meaningful.
const ok = await asUser(A1, `select public.find_admission_duplicates('Tenant Probe','2015-01-02','') as r`);
check(ok[0].r.length === 1, 'school 1 admin finds their own application through the duplicate search');
const none = await asUser(A2, `select public.find_admission_duplicates('Tenant Probe','2015-01-02','') as r`);
check(none[0].r.length === 0, 'school 2 admin does not see it through the duplicate search');
void SES2;
finish('Multi-school negative suite');
