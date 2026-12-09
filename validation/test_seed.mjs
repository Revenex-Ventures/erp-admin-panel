// Seed contract test: supabase/seed.sql must run cleanly (twice), produce rows
// in the shapes src/types.ts expects, create working login rows, and keep the
// two demo schools apart. Run: node validation/test_seed.mjs
import { readFile } from 'node:fs/promises';
import { bootstrap, check, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const seed = await readFile('supabase/seed.sql', 'utf8');
await db.exec(seed);
await db.exec(seed);
check(true, 'seed.sql ran twice without error (idempotent)');

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const S1 = 'school_demo_01';
const S2 = 'school_demo_02';

// Accounts
check(Number((await one(`select count(*) c from public.profiles where school_id=$1`, [S1])).c) === 7, 'school 1 has 7 profiles');
check(Number((await one(`select count(*) c from public.profiles where school_id=$1 and role in ('ADMIN','TEACHER','PARENT')`, [S2])).c) === 3, 'school 2 has 3 profiles');
const noIdentity = await one(`select count(*) c from public.profiles p where p.school_id in ($1,$2) and not exists (select 1 from auth.identities i where i.user_id=p.id and i.provider='email')`, [S1, S2]);
check(Number(noIdentity.c) === 0, 'every seeded profile has an email identity row');
const badTokens = await one(`select count(*) c from auth.users where email like '%@revenex.demo' and id::text ~ '^[ab]0000000' and (confirmation_token is null or recovery_token is null or email_change is null or email_change_token_new is null)`);
check(Number(badTokens.c) === 0, 'token columns are empty strings, not NULL (GoTrue requirement)');
const badHash = await one(`select count(*) c from auth.users where id::text ~ '^[ab]0000000' and extensions.crypt('DemoPass123!', encrypted_password) <> encrypted_password`);
check(Number(badHash.c) === 0, 'demo password verifies against every stored hash');

// Payload shapes (src/types.ts)
const num = (v) => typeof v === 'number';
const str = (v) => typeof v === 'string' && v.length > 0;
async function shape(table, fn, label) {
  const rows = (await db.query(`select id, payload from public.${table} where school_id in ($1,$2)`, [S1, S2])).rows;
  const bad = rows.filter((r) => !fn(r.payload)).map((r) => r.id);
  check(rows.length > 0 && bad.length === 0, `${label}: ${rows.length} rows match types.ts${bad.length ? ` (bad: ${bad})` : ''}`);
}
const CATS = ['SUPPLIES', 'REPAIRS', 'UTILITIES', 'SALARY', 'TRANSPORT', 'EVENTS', 'OTHER'];
await shape('expenses', (p) => num(p.amountPaise) && str(p.paidTo) && CATS.includes(p.category) && /^\d{4}-\d\d-\d\d$/.test(p.date), 'expenses');
await shape('library_books', (p) => str(p.title) && num(p.totalCopies) && num(p.availableCopies) && p.availableCopies <= p.totalCopies, 'library_books');
await shape('inventory', (p) => str(p.itemName) && num(p.quantity) && str(p.condition) && num(p.estimatedValue), 'inventory');
await shape('transport_routes', (p) => str(p.routeNumber) && num(p.totalCapacity) && p.assignedStudents <= p.totalCapacity, 'transport_routes');
await shape('leave_requests', (p) => str(p.applicantName) && num(p.daysCount) && ['PENDING', 'APPROVED', 'REJECTED'].includes(p.status), 'leave_requests');
await shape('teachers', (p) => str(p.qualification) && num(p.weeklyPeriods) && str(p.employeeId) && Array.isArray(p.assignedClasses), 'teachers');
await shape('students', (p) => str(p.admissionNumber) && num(p.rollNumber) && str(p.classGrade) && str(p.parentName), 'students');
await shape('fee_records', (p) => num(p.totalFee) && num(p.paidAmount) && p.totalFee === p.tuitionFee + p.examFee + p.transportFee + p.labLibraryFee - p.discountScholarship && Array.isArray(p.transactions), 'fee_records (totals add up)');
await shape('pta_members', (p) => str(p.name), 'pta_members');
await shape('events', (p) => str(p.title) && str(p.date), 'events');

// Relationships
const orphanStudents = await one(`select count(*) c from public.students s where s.school_id in ($1,$2) and not exists (select 1 from public.sections x where x.id=s.section_id and x.school_id=s.school_id and x.session_id=s.session_id)`, [S1, S2]);
check(Number(orphanStudents.c) === 0, 'every student sits in a section of the same school and session');
const orphanFees = await one(`select count(*) c from public.fee_records f where f.school_id in ($1,$2) and not exists (select 1 from public.students s where s.id=f.student_id and s.school_id=f.school_id)`, [S1, S2]);
check(Number(orphanFees.c) === 0, 'every fee record belongs to a student of the same school');

// Tenant isolation as real users
const admin1 = 'a0000000-0000-0000-0000-000000000001';
const admin2 = 'b0000000-0000-0000-0000-000000000001';
const parent2 = 'b0000000-0000-0000-0000-000000000003';
for (const [uid, own, other, who] of [[admin1, S1, S2, 'school 1 admin'], [admin2, S2, S1, 'school 2 admin']]) {
  for (const table of ['students', 'fee_records', 'expenses', 'leave_requests', 'notices', 'library_books', 'profiles']) {
    const mine = Number((await asUser(uid, `select count(*) c from public.${table} where school_id=$1`, [own]))[0].c);
    const theirs = Number((await asUser(uid, `select count(*) c from public.${table} where school_id=$1`, [other]))[0].c);
    check(mine > 0 && theirs === 0, `${who} reads own ${table} (${mine}) and none of the other school's (${theirs})`);
  }
}
const parentFees = (await asUser(parent2, `select student_id from public.fee_records`)).map((r) => r.student_id);
check(parentFees.length === 1 && parentFees[0] === 'r_stu_isha', 'school 2 parent sees only their own child fee record');

finish('Seed contract test');
