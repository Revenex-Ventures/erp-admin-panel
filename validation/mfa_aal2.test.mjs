// Server-side AAL2 enforcement for privileged staff writes (migration 202612120027).
// Run: node validation/mfa_aal2.test.mjs
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

const asAal1 = (uid, sql, p = []) => asUser(uid, sql, p, { aal: 'aal1' });
const asAal2 = (uid, sql, p = []) => asUser(uid, sql, p, { aal: 'aal2' });

const publishNotice = "select public.write_notice('mfa_principal_notice',$1::jsonb,'Teachers',null,0)";
const notice = JSON.stringify({ title: 'Principal MFA check', content: 'Synthetic sign-in acceptance fixture', category: 'CIRCULAR' });
await rejectsWith(asAal1(IDS.principal, publishNotice, [notice]), '42501', 'password-only principal cannot publish an Android notice');
await asAal2(IDS.principal, publishNotice, [notice]);
check((await q("select count(*)::int as n from public.notices where id='mfa_principal_notice'"))[0].n === 1,
  'verified principal can publish the same Android notice');

const changeSessionDate = "update public.academic_sessions set starts_on=date '2026-06-01', ends_on=null where school_id=$1 and id=$2 returning starts_on::text";
await rejectsWith(asAal1(IDS.admin, changeSessionDate, [SCHOOL, SESSION]), '42501', 'session dates require administrator AAL2');
check((await asAal2(IDS.admin, changeSessionDate, [SCHOOL, SESSION]))[0]?.starts_on === '2026-06-01', 'verified administrator can edit current session dates');

check((await asAal1(IDS.admin, 'select erp_private.aal2() as a'))[0].a === false, 'aal1 session reports no aal2');
check((await asAal2(IDS.admin, 'select erp_private.aal2() as a'))[0].a === true, 'aal2 session reports aal2');
check((await asUser(IDS.admin, 'select erp_private.aal2() as a', [], { aal: null }))[0].a === false, 'missing assurance fails closed rather than SQL NULL');
await rejectsWith(asUser(IDS.admin, `insert into public.classes(id,school_id,session_id,grade) values ('missing_aal',$1,$2,'95')`, [SCHOOL, SESSION], { aal: null }), '42501', 'missing assurance cannot bypass privileged write trigger');

// ------------------------------------------------------------- reads stay open
check((await asAal1(IDS.admin, 'select count(*)::int as n from public.classes'))[0].n >= 1, 'aal1 staff can still read classes');
check((await asAal1(IDS.admin, 'select public.expense_totals() as r'))[0].r !== null, 'aal1 staff can still read expense totals');

// ------------------------------------------------- privileged direct writes
await rejectsWith(
  asAal1(IDS.admin, `insert into public.classes(id,school_id,session_id,grade) values ('mfa_c1',$1,$2,'99')`, [SCHOOL, SESSION]),
  '42501',
  'aal1 admin cannot insert a class',
);
check((await q(`select 1 from public.classes where id='mfa_c1'`)).length === 0, 'the rejected aal1 insert wrote nothing');

await asAal2(IDS.admin, `insert into public.classes(id,school_id,session_id,grade) values ('mfa_c2',$1,$2,'98')`, [SCHOOL, SESSION]);
check((await q(`select 1 from public.classes where id='mfa_c2'`)).length === 1, 'aal2 admin can insert a class');

await rejectsWith(
  asAal1(IDS.admin, `update public.classes set grade='97' where id='mfa_c2'`),
  '42501',
  'aal1 admin cannot update a class',
);
check((await q(`select grade from public.classes where id='mfa_c2'`))[0].grade === '98', 'the rejected aal1 update changed nothing');

await rejectsWith(
  asAal1(IDS.admin, `delete from public.classes where id='mfa_c2'`),
  '42501',
  'aal1 admin cannot delete a class',
);
await asAal2(IDS.admin, `delete from public.classes where id='mfa_c2'`);
check((await q(`select 1 from public.classes where id='mfa_c2'`)).length === 0, 'aal2 admin can delete a class');

// ------------------------------------------------- privileged RPC writes
const expense = JSON.stringify({ date: '2026-12-04', category: 'SUPPLIES', paidTo: 'MFA Stationery', amountPaise: 12000, note: '' });
await rejectsWith(
  asAal1(IDS.admin, `select public.save_expense(null,$1::jsonb,'')`, [expense]),
  '42501',
  'aal1 admin cannot record an expense through the RPC',
);
const saved = (await asAal2(IDS.admin, `select public.save_expense(null,$1::jsonb,'') as r`, [expense]))[0].r;
check(saved && saved.id, 'aal2 admin can record an expense through the RPC');

// ------------------------------------------------- non-staff roles are unchanged
await asAal1(
  IDS.teacher,
  `select public.request_leave('mfa_leave','Casual Leave','2026-12-11','2026-12-11','MFA regression check')`,
);
check((await q(`select 1 from public.leave_requests where id='mfa_leave'`)).length === 1, 'a teacher can request leave at aal1');

// ------------------------------------------------- service role is not blocked
// Supabase's service_role has BYPASSRLS; PGlite creates a plain role, so model both here.
await db.query('alter role service_role bypassrls');
await db.query('grant insert on public.classes to service_role');
await db.exec('begin');
try {
  await db.exec('set local role service_role');
  await db.query(`insert into public.classes(id,school_id,session_id,grade) values ('mfa_svc',$1,$2,'96')`, [SCHOOL, SESSION]);
  await db.exec('commit');
} catch (err) {
  await db.exec('rollback');
  throw err;
}
check((await q(`select 1 from public.classes where id='mfa_svc'`)).length === 1, 'service role writes are not blocked');

// ------------------------------------------------- login ID assignment is privileged
const parent = (await q('select id from public.profiles where role=$1 limit 1', ['PARENT']))[0];
await rejectsWith(
  asAal1(IDS.admin, 'select public.assign_login_id($1,$2)', [parent.id, 'P-AAL1']),
  '42501',
  'aal1 admin cannot assign a Login ID',
);
const assigned = (await asAal2(IDS.admin, 'select public.assign_login_id($1,$2) as r', [parent.id, 'P-AAL2']))[0].r;
check(assigned.login_id === 'P-AAL2', 'aal2 admin can assign a parent Login ID');

finish('mfa aal2 enforcement');
