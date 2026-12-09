// Records, faculty, renames and document protection (migration 24).
// Run: node validation/records_faculty.test.mjs
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const ADMIN = IDS.admin;
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const rpc = (uid, sql, p = []) => asUser(uid, sql, p).then((r) => r[0]);
const X_ADMIN = '00000000-0000-0000-0000-0000000000f1';
await db.query(`insert into auth.users(id,email) values ($1,'x@test')`, [X_ADMIN]);
await db.query(`insert into public.schools(id,name) values ('sch_x','X')`);
await db.query(`insert into public.academic_sessions(id,school_id,name) values ('ses_x','sch_x','2026')`);
await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,'sch_x','ses_x','ADMIN','X Admin','x@test')`, [X_ADMIN]);
const revs = async (table, id) => (await q(`select action, reason, before, after from public.record_revisions where table_name=$1 and record_id=$2 order by id`, [table, id]));

// ============================================================== expenses
const exp = (o = {}) => ({ date: '2026-11-04', category: 'SUPPLIES', paidTo: 'Sharma Stationery', amountPaise: 185000, note: 'Chart paper', ...o });
const saveExp = (uid, id, payload, reason = '') => rpc(uid, `select public.save_expense($1,$2::jsonb,$3) as r`, [id, JSON.stringify(payload), reason]).then((x) => x.r);
const created = await saveExp(ADMIN, null, exp());
check(created.payload.status === 'ACTIVE' && created.payload.recordedBy && created.payload.amountPaise === 185000, 'expense created with status, recorder and amount');
check((await revs('expenses', created.id)).length === 1, 'creation has a revision');
for (const [bad, label] of [
  [exp({ amountPaise: 0 }), 'zero amount'], [exp({ amountPaise: -5 }), 'negative amount'], [exp({ amountPaise: 12.5 }), 'fractional paise'],
  [exp({ amountPaise: '100' }), 'text amount'], [exp({ date: '2999-01-01' }), 'future date'], [exp({ date: '04/11/2026' }), 'bad date format'],
  [exp({ category: 'BRIBES' }), 'unknown category'], [exp({ paidTo: 'x' }), 'short payee'], [{ ...exp(), status: 'VOID' }, 'client-set status'],
]) await rejectsWith(saveExp(ADMIN, null, bad), '23514', `expense rejects ${label}`);
await rejectsWith(saveExp(ADMIN, created.id, exp({ amountPaise: 190000 }), ''), '23514', 'editing needs a reason');
const edited = await saveExp(ADMIN, created.id, exp({ amountPaise: 190000, note: 'Corrected invoice' }), 'Invoice total was wrong');
check(edited.payload.amountPaise === 190000 && edited.payload.lastEditedBy && edited.payload.recordedBy === created.payload.recordedBy, 'edit applies and keeps the original recorder');
const h = await revs('expenses', created.id);
check(h.length === 2 && h[1].action === 'UPDATE' && h[1].before.amountPaise === 185000 && h[1].after.amountPaise === 190000 && h[1].reason === 'Invoice total was wrong', 'revision keeps the old and new amount and the reason');
await rejectsWith(rpc(ADMIN, `select public.void_expense($1,'')`, [created.id]), '23514', 'voiding needs a reason');
const voided = (await rpc(ADMIN, `select public.void_expense($1,'Duplicate entry') as r`, [created.id])).r;
check(voided.payload.status === 'VOID' && voided.payload.voidReason === 'Duplicate entry', 'expense is voided, not deleted');
check((await q(`select 1 from public.expenses where id=$1`, [created.id])).length === 1, 'the voided row still exists');
await rejectsWith(saveExp(ADMIN, created.id, exp(), 'try'), '23514', 'a voided expense cannot be edited');
await rejectsWith(rpc(ADMIN, `select public.void_expense($1,'again')`, [created.id]), '23514', 'a voided expense cannot be voided twice');
check((await revs('expenses', created.id)).map((r) => r.action).join() === 'CREATE,UPDATE,VOID', 'history reads CREATE, UPDATE, VOID');
const tot = (await rpc(ADMIN, `select public.expense_totals() as r`)).r;
check(tot.session === 0 && tot.voided === 1 && tot.count === 0, 'totals exclude the voided expense');
const live = await saveExp(ADMIN, null, exp({ amountPaise: 50000, date: new Date().toISOString().slice(0, 10) }));
const tot2 = (await rpc(ADMIN, `select public.expense_totals() as r`)).r;
check(tot2.session === 50000 && tot2.month === 50000 && tot2.count === 1, 'totals count live expenses and the current month');
await rejectsWith(rpc(IDS.teacher, `select public.expense_totals()`), '42501', 'teacher cannot read expense totals');
await rejectsWith(asUser(ADMIN, `insert into public.expenses(id,school_id,session_id,payload) values ('x1',$1,$2,'{}')`, [SCHOOL, SESSION]), '42501', 'direct expense insert is closed');
await rejectsWith(asUser(ADMIN, `update public.expenses set payload='{}' where id=$1`, [created.id]), '42501', 'direct expense update is closed');
await rejectsWith(asUser(ADMIN, `delete from public.expenses where id=$1`, [created.id]), '42501', 'direct expense delete is closed');
await rejectsWith(saveExp(IDS.teacher, null, exp()), '42501', 'teacher cannot record an expense');
await rejectsWith(rpc(X_ADMIN, `select public.void_expense($1,'cross school')`, [created.id]), 'P0002', "another school's admin cannot void it");
check((await asUser(X_ADMIN, `select 1 from public.record_revisions`)).length === 0, "another school's admin reads no revisions");
check((await asUser(IDS.teacher, `select 1 from public.record_revisions`)).length === 0, 'teacher reads no revisions');

// ============================================== events, books, assets, routes
const cat = (uid, table, id, payload, reason = '') => rpc(uid, `select public.save_catalog_record($1,$2,$3::jsonb,$4) as r`, [table, id, JSON.stringify(payload), reason]).then((x) => x.r);
const del = (uid, table, id, reason = 'No longer needed') => asUser(uid, `select public.delete_catalog_record($1,$2,$3)`, [table, id, reason]);
const ev = (o = {}) => ({ title: 'Sports Day', date: '12 Dec 2026', time: '09:00', location: 'Main Ground', category: 'SPORTS', organizer: 'PE Dept', description: '', ...o });
const e1 = await cat(ADMIN, 'events', null, ev());
check(e1.id.startsWith('evt_') && e1.payload.schoolId === SCHOOL && e1.payload.id === e1.id, 'event created with server-set id and school');
for (const [bad, label] of [[ev({ date: '2026-12-12' }), 'ISO date'], [ev({ date: '31 Feb 2026' }), 'impossible date'], [ev({ time: '9am' }), 'bad time'], [ev({ category: 'PARTY' }), 'unknown category'], [ev({ title: '' }), 'empty title'], [{ ...ev(), owner: 'x' }, 'unknown field']])
  await rejectsWith(cat(ADMIN, 'events', null, bad), '23514', `event rejects ${label}`);
const e2 = await cat(ADMIN, 'events', e1.id, ev({ title: 'Sports Day 2026', time: '10:30' }), 'Moved by an hour');
check(e2.payload.title === 'Sports Day 2026' && (await revs('events', e1.id)).length === 2, 'event edit saved with a revision');
await rejectsWith(cat(ADMIN, 'events', 'no_such', ev()), 'P0002', 'editing an unknown event fails');
await rejectsWith(cat(ADMIN, 'nope', null, ev()), '23514', 'unknown record type is refused');
await rejectsWith(cat(IDS.teacher, 'events', null, ev()), '42501', 'teacher cannot add an event');
await rejectsWith(cat(X_ADMIN, 'events', e1.id, ev()), 'P0002', "another school's admin cannot edit the event");
await rejectsWith(del(ADMIN, 'events', e1.id, ''), '23514', 'removal needs a reason');
await rejectsWith(del(X_ADMIN, 'events', e1.id), 'P0002', "another school's admin cannot remove it");
await del(ADMIN, 'events', e1.id);
check((await q(`select 1 from public.events where id=$1`, [e1.id])).length === 0, 'event removed');
const eh = await revs('events', e1.id);
check(eh.at(-1).action === 'DELETE' && eh.at(-1).before.title === 'Sports Day 2026', 'removal keeps a snapshot of the deleted event');

const book = (o = {}) => ({ title: 'Wings of Fire', author: 'A. P. J. Abdul Kalam', isbn: '9788173711466', category: 'Biography', totalCopies: 5, availableCopies: 5, shelfLocation: 'BIO-1', ...o });
const b1 = await cat(ADMIN, 'library_books', null, book({ issuedCount: 99 }).constructor === Object ? { ...book(), issuedCount: 99 } : book());
check(b1.payload.issuedCount === 0, 'a client-sent issued counter is ignored on create');
await rejectsWith(cat(ADMIN, 'library_books', null, book({ availableCopies: 6 })), '23514', 'available copies above total are refused');
await rejectsWith(cat(ADMIN, 'library_books', null, book({ totalCopies: 0 })), '23514', 'zero total copies refused');
await db.query(`update public.library_books set payload=payload||'{"availableCopies":3,"issuedCount":4}' where id=$1`, [b1.id]);
const b2 = await cat(ADMIN, 'library_books', b1.id, { ...book({ availableCopies: 3, shelfLocation: 'BIO-2' }), issuedCount: 0 }, 'Re-shelved');
check(b2.payload.issuedCount === 4 && b2.payload.shelfLocation === 'BIO-2', 'an edit cannot reset the issued counter');
await rejectsWith(del(ADMIN, 'library_books', b1.id), '23514', 'a book with copies out cannot be removed');
await db.query(`update public.library_books set payload=payload||'{"availableCopies":5}' where id=$1`, [b1.id]);
await del(ADMIN, 'library_books', b1.id);
check((await q(`select 1 from public.library_books where id=$1`, [b1.id])).length === 0, 'a fully returned book can be removed');

const asset = (o = {}) => ({ itemName: 'Laptop', category: 'IT Equipment', location: 'Lab 1', quantity: 24, condition: 'Good', purchaseDate: 'Jun 2024', estimatedValue: 96000000, ...o });
const i1 = await cat(ADMIN, 'inventory', null, asset());
await rejectsWith(cat(ADMIN, 'inventory', null, asset({ quantity: -1 })), '23514', 'negative quantity refused');
await rejectsWith(cat(ADMIN, 'inventory', null, asset({ estimatedValue: 'lots' })), '23514', 'text value refused');
const i2 = await cat(ADMIN, 'inventory', i1.id, asset({ quantity: 22, condition: 'Fair' }), 'Two written off');
check(i2.payload.quantity === 22 && (await revs('inventory', i1.id)).length === 2, 'asset edit saved with a revision');
await del(ADMIN, 'inventory', i1.id);
check((await q(`select 1 from public.inventory where id=$1`, [i1.id])).length === 0, 'asset removed');

const route = (o = {}) => ({ routeNumber: 'R1', routeName: 'North Loop', vehicleNumber: 'MH-12-1001', driverName: 'Driver One', driverPhone: '+91 90000 00001', totalCapacity: 40, assignedStudents: 30, stops: ['Sector 5', 'School Gate'], pickupStartTime: '07:15', dropStartTime: '15:40', monthlyFare: 120000, ...o });
const r1 = await cat(ADMIN, 'transport_routes', null, route());
await rejectsWith(cat(ADMIN, 'transport_routes', null, route({ assignedStudents: 41 })), '23514', 'more students than seats refused');
await rejectsWith(cat(ADMIN, 'transport_routes', null, route({ driverPhone: 'call me' })), '23514', 'bad driver phone refused');
await rejectsWith(cat(ADMIN, 'transport_routes', null, route({ pickupStartTime: '7:15am' })), '23514', 'bad time refused');
await rejectsWith(cat(ADMIN, 'transport_routes', null, route({ stops: [1] })), '23514', 'non-text stop refused');
const r2 = await cat(ADMIN, 'transport_routes', r1.id, route({ driverName: 'Driver Two' }), 'Driver changed');
check(r2.payload.driverName === 'Driver Two' && r2.payload.stops.length === 2, 'route edit saved');
await rejectsWith(del(ADMIN, 'transport_routes', r1.id), '23514', 'a route with students cannot be removed');
await cat(ADMIN, 'transport_routes', r1.id, route({ assignedStudents: 0 }), 'Students moved');
await del(ADMIN, 'transport_routes', r1.id);
check((await q(`select 1 from public.transport_routes where id=$1`, [r1.id])).length === 0, 'an empty route can be removed');

// =================================================================== faculty
const T = '00000000-0000-0000-0000-0000000000b1';
await db.query(`insert into auth.users(id,email) values ($1,'fac@test')`, [T]);
await db.query(`insert into public.classes(id,school_id,session_id,grade) values ('rn_c11',$1,$2,'11'),('rn_c12',$1,$2,'12')`, [SCHOOL, SESSION]);
await db.query(`insert into public.sections(id,school_id,session_id,class_id,division) values ('rn_s11a',$1,$2,'rn_c11','A'),('rn_s11b',$1,$2,'rn_c11','B'),('rn_s12a',$1,$2,'rn_c12','A')`, [SCHOOL, SESSION]);
await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,$2,$3,'TEACHER','Faculty One','fac@test')`, [T, SCHOOL, SESSION]);
await db.query(`insert into public.teachers(id,school_id,session_id,profile_id,payload) values ('t_fac1',$1,$2,$3,'{"id":"t_fac1","name":"Faculty One","employeeId":"E1","subjects":["Maths"],"assignedClasses":[],"status":"ACTIVE"}')`, [SCHOOL, SESSION, T]);
const fac = (uid, patch, reason = '') => rpc(uid, `select public.save_faculty_profile('t_fac1',$1::jsonb,$2) as r`, [JSON.stringify(patch), reason]).then((x) => x.r);
const f1 = await fac(ADMIN, { name: 'Faculty Renamed', department: 'Science', subjects: ['Physics', 'Maths'], experienceYears: 7, weeklyPeriods: 24, phone: '+91 98000 11111' });
check(f1.payload.name === 'Faculty Renamed' && f1.payload.subjects.length === 2 && f1.payload.employeeId === 'E1', 'faculty profile edited, other fields kept');
check((await q(`select name from public.profiles where id=$1`, [T]))[0].name === 'Faculty Renamed', 'the login profile name follows the faculty name');
for (const [bad, label] of [[{ email: 'x@y.z' }, 'email (belongs to the login)'], [{ name: 'Ab' }, 'short name'], [{ subjects: 'Maths' }, 'non-list subjects'], [{ experienceYears: 99 }, 'implausible experience'], [{ phone: 'abc' }, 'bad phone'], [{ subjects: Array(13).fill('x') }, 'too many subjects']])
  await rejectsWith(fac(ADMIN, bad), '23514', `faculty rejects ${label}`);
await rejectsWith(fac(IDS.teacher, { department: 'x' }), '42501', 'a teacher cannot edit faculty records');
await rejectsWith(fac(X_ADMIN, { department: 'x' }), 'P0002', "another school's admin cannot edit faculty");
const sec = (uid, ids) => rpc(uid, `select public.set_teacher_sections('t_fac1',$1::text[]) as r`, [ids]).then((x) => x.r);
const s1 = await sec(ADMIN, ['rn_s11a', 'rn_s12a', 'rn_s11a']);
check(JSON.stringify(s1.payload.assignedClasses) === JSON.stringify(['11-A', '12-A']), 'sections assigned, duplicates collapsed, labels rebuilt');
check((await q(`select count(*) c from public.section_teachers where profile_id=$1`, [T]))[0].c == 2, 'two assignment rows exist');
await rejectsWith(sec(ADMIN, ['nope']), '23514', 'an unknown section is refused');
await rejectsWith(sec(ADMIN, Array.from({ length: 13 }, (_, i) => `s${i}`)), '23514', 'more than 12 sections refused');
await rejectsWith(sec(IDS.teacher, ['rn_s11a']), '42501', 'a teacher cannot assign sections');
const s2 = await sec(ADMIN, ['rn_s11b']);
check(JSON.stringify(s2.payload.assignedClasses) === JSON.stringify(['11-B']) && (await q(`select count(*) c from public.section_teachers where profile_id=$1`, [T]))[0].c == 1, 'reassigning replaces the previous sections');
await sec(ADMIN, ['rn_s11a', 'rn_s11b']);
const arch = (uid, id, on, why) => rpc(uid, `select public.set_teacher_archived($1,$2,$3) as r`, [id, on, why]).then((x) => x.r);
await rejectsWith(arch(ADMIN, 't_fac1', true, ''), '23514', 'archiving needs a reason');
const a1 = await arch(ADMIN, 't_fac1', true, 'Left the school');
check(a1.payload.status === 'ARCHIVED' && a1.payload.assignedClasses.length === 0, 'faculty archived and unassigned');
check((await q(`select count(*) c from public.section_teachers where profile_id=$1`, [T]))[0].c == 0, 'archiving removes the teaching assignments');
check((await q(`select 1 from public.teachers where id='t_fac1'`)).length === 1, 'the faculty record is kept');
await rejectsWith(sec(ADMIN, ['rn_s11a']), '23514', 'an archived teacher cannot be assigned');
await rejectsWith(arch(ADMIN, 't_fac1', true, 'again'), '23514', 'cannot archive twice');
const a2 = await arch(ADMIN, 't_fac1', false, 'Returned');
check(a2.payload.status === 'ACTIVE' && JSON.stringify(a2.payload.assignedClasses) === JSON.stringify(['11-A', '11-B']), 'restore brings back the earlier sections');
const own = (await q(`select id from public.teachers where profile_id=$1`, [ADMIN]))[0];
if (own) await rejectsWith(arch(ADMIN, own.id, true, 'self'), '23514', 'you cannot archive your own record');
const th = (await revs('teachers', 't_fac1')).map((r) => r.action).join();
check(th === 'UPDATE,ASSIGN,ASSIGN,ASSIGN,ARCHIVE,RESTORE', `faculty history is complete (${th})`);

// ============================================================ rename safety
await db.query(`insert into public.students(id,school_id,session_id,section_id,payload) values
  ('rn_st1',$1,$2,'rn_s11a','{"name":"Child A","admissionNumber":"RN1","classGrade":"11","division":"A"}'),
  ('rn_st2',$1,$2,'rn_s11b','{"name":"Child B","admissionNumber":"RN2","classGrade":"11","division":"B"}'),
  ('rn_st3',$1,$2,'rn_s12a','{"name":"Child C","admissionNumber":"RN3","classGrade":"12","division":"A"}'),
  ('rn_trap',$1,$2,'rn_s12a','{"name":"Trap Child","admissionNumber":"RN4","classGrade":"12","division":"A","note":"11 A scholarship"}')`, [SCHOOL, SESSION]);
await db.query(`insert into public.fee_records(id,school_id,session_id,section_id,student_id,payload) values
  ('rn_f1',$1,$2,'rn_s11a','rn_st1','{"studentName":"Child A","classGrade":"11","division":"A","totalFee":1000,"paidAmount":250,"tuitionFee":1000,"examFee":0,"transportFee":0,"labLibraryFee":0,"discountScholarship":0,"status":"PARTIAL","dueDate":"","transactions":[]}'),
  ('rn_f3',$1,$2,'rn_s12a','rn_st3','{"studentName":"Child C","classGrade":"12","division":"A","totalFee":900,"paidAmount":0,"tuitionFee":900,"examFee":0,"transportFee":0,"labLibraryFee":0,"discountScholarship":0,"status":"PENDING","dueDate":"","transactions":[]}')`, [SCHOOL, SESSION]);
await db.query(`insert into public.timetables(id,school_id,session_id,section_id,payload) values ('rn_tt1',$1,$2,'rn_s11a','{"classGrade":"11","division":"A","subject":"Maths"}')`, [SCHOOL, SESSION]);
const before12 = (await q(`select payload from public.students where id='rn_st3'`))[0].payload;

await rejectsWith(rpc(ADMIN, `select public.rename_class('rn_c11','12')`), '23514', 'renaming to another class name is refused');
await rejectsWith(rpc(ADMIN, `select public.rename_class('rn_c11','bad;name')`), '23514', 'unsafe class names are refused');
await rejectsWith(rpc(ADMIN, `select public.rename_class('rn_c11','11')`), '23514', 'renaming to the same name is refused');
await rejectsWith(rpc(IDS.teacher, `select public.rename_class('rn_c11','XI')`), '42501', 'teacher cannot rename a class');
await rejectsWith(rpc(X_ADMIN, `select public.rename_class('rn_c11','XI')`), 'P0002', "another school's admin cannot rename a class");
const rc = (await rpc(ADMIN, `select public.rename_class('rn_c11','XI','Roman numerals') as r`)).r;
check(rc.grade === 'XI' && rc.updated.students === 2 && rc.updated.fee_records === 1 && rc.updated.timetables === 1, `class renamed and ${JSON.stringify(rc.updated)} rows relabelled`);
check((await q(`select payload from public.students where id in ('rn_st1','rn_st2') order by id`)).every((r) => r.payload.classGrade === 'XI'), 'students of both sections show the new grade');
check(JSON.stringify((await q(`select payload from public.students where id='rn_st3'`))[0].payload) === JSON.stringify(before12), "another class's student is untouched");
check((await q(`select payload from public.students where id='rn_trap'`))[0].payload.note === '11 A scholarship', 'free text that mentions the old name is not rewritten');
const fee = (await q(`select payload from public.fee_records where id='rn_f1'`))[0].payload;
check(fee.classGrade === 'XI' && fee.paidAmount === 250 && fee.totalFee === 1000 && fee.status === 'PARTIAL', 'the fee record has the new grade and unchanged money fields');
check((await q(`select payload from public.fee_records where id='rn_f3'`))[0].payload.classGrade === '12', "another class's fee record is untouched");
check(JSON.stringify((await q(`select payload from public.teachers where id='t_fac1'`))[0].payload.assignedClasses) === JSON.stringify(['XI-A', 'XI-B']), 'teacher assignment labels follow the rename');
check((await q(`select grade from public.classes where id='rn_c11'`))[0].grade === 'XI', 'the class row has the new grade');
const rh = await revs('classes', 'rn_c11');
check(rh.length === 1 && rh[0].action === 'RENAME' && rh[0].before.grade === '11' && rh[0].reason === 'Roman numerals', 'the rename is in the revision history');

await rejectsWith(rpc(ADMIN, `select public.rename_section('rn_s11a','B')`), '23514', 'renaming to an existing division is refused');
await rejectsWith(rpc(ADMIN, `select public.rename_section('rn_s11a','!')`), '23514', 'unsafe division refused');
const rs = (await rpc(ADMIN, `select public.rename_section('rn_s11a','c') as r`)).r;
check(rs.division === 'C' && rs.updated.students === 1 && rs.updated.fee_records === 1 && rs.updated.timetables === 1, 'section renamed and uppercased; its rows relabelled');
check((await q(`select payload from public.students where id='rn_st1'`))[0].payload.division === 'C' && (await q(`select payload from public.students where id='rn_st2'`))[0].payload.division === 'B', 'only the renamed section’s students changed');
check(JSON.stringify((await q(`select payload from public.teachers where id='t_fac1'`))[0].payload.assignedClasses) === JSON.stringify(['XI-C', 'XI-B']), 'teacher labels follow the section rename');
// Existing screens still resolve students through the section row, not the text.
check((await q(`select count(*) c from public.students s join public.sections x on x.id=s.section_id join public.classes c on c.id=x.class_id where s.id='rn_st1' and s.payload->>'classGrade'=c.grade and s.payload->>'division'=x.division`))[0].c == 1, 'student payload and section row agree after the rename');

// ============================================== admission document protection
const fid = '77777777-aaaa-bbbb-cccc-000000000001', fid2 = '77777777-aaaa-bbbb-cccc-000000000002';
for (const f of [fid, fid2]) {
  const path = `${SCHOOL}/${SESSION}/${ADMIN}/${f}`;
  await db.query(`insert into public.file_metadata(id,school_id,session_id,owner_id,object_path,name,mime_type,size_bytes,inspected_at) values ($1,$2,$3,$4,$5,'d.pdf','application/pdf',100,now())`, [f, SCHOOL, SESSION, ADMIN, path]);
  await db.query(`insert into storage.objects(bucket_id,name) values ('erp-documents',$1)`, [path]);
}
const app = (await rpc(ADMIN, `select public.create_admission_application($1::jsonb) as r`, [JSON.stringify({ applicant: { name: 'Doc Child' } })])).r;
await rpc(ADMIN, `select public.attach_admission_document($1,$2,'BIRTH_CERTIFICATE')`, [app.id, fid]);
const gone = await asUser(ADMIN, `delete from storage.objects where bucket_id='erp-documents' and name=$1 returning name`, [`${SCHOOL}/${SESSION}/${ADMIN}/${fid}`]);
check(gone.length === 0, 'the owner can no longer delete the stored object of an attached admission document');
const gone2 = await asUser(ADMIN, `delete from storage.objects where bucket_id='erp-documents' and name=$1 returning name`, [`${SCHOOL}/${SESSION}/${ADMIN}/${fid2}`]);
check(gone2.length === 1, 'an unattached upload can still be deleted by its owner (original rule kept)');
await rpc(ADMIN, `select public.detach_admission_document((select id from public.admission_documents where file_id=$1))`, [fid]);
const gone3 = await asUser(ADMIN, `delete from storage.objects where bucket_id='erp-documents' and name=$1 returning name`, [`${SCHOOL}/${SESSION}/${ADMIN}/${fid}`]);
check(gone3.length === 1, 'after the document is detached the object can be deleted again');

finish('Records, faculty, rename and document protection test');
