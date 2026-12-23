// School Code + Login ID resolution (migration 202612100025). Run: node --liftoff-only validation/login_ids.test.mjs
import { bootstrap, IDS, SCHOOL, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;

async function asRole(role, sql, params = []) {
  await db.exec('begin');
  try {
    await db.exec(`set local role ${role}`);
    const res = await db.query(sql, params);
    await db.exec('commit');
    return res.rows;
  } catch (err) { await db.exec('rollback'); throw err; }
}
const resolve = (code, id, client = 'client-a') =>
  asRole('service_role', 'select public.resolve_login_id($1,$2,$3) as r', [code, id, client]).then((r) => r[0].r);
const setCode = (uid, code) => asUser(uid, 'select public.set_school_login_code($1) as r', [code]).then((r) => r[0].r);
const assign = (uid, user, id) => asUser(uid, 'select public.assign_login_id($1,$2) as r', [user, id]).then((r) => r[0].r);
const resetLimits = () => db.query('delete from public.login_lookup_limits');

// second school with its own admin and teacher
const X_ADMIN = '00000000-0000-0000-0000-0000000000f1';
const X_TEACHER = '00000000-0000-0000-0000-0000000000f2';
await db.query(`insert into public.schools(id,name) values ('sch_x','X School')`);
await db.query(`insert into public.academic_sessions(id,school_id,name) values ('ses_x','sch_x','2026')`);
for (const [id, e, role] of [[X_ADMIN, 'xadmin@test', 'ADMIN'], [X_TEACHER, 'xteacher@test', 'TEACHER']]) {
  await db.query('insert into auth.users(id,email) values ($1,$2)', [id, e]);
  await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,'sch_x','ses_x',$3::public.erp_role,'X',$2)`, [id, e, role]);
}

// --- School Code
const c1 = await setCode(IDS.admin, ' rvx01 ');
check(c1.code === 'RVX01', 'admin sets the School Code, normalised to upper case');
await rejectsWith(setCode(X_ADMIN, 'RVX01'), '23505', 'another school cannot take the same School Code');
await setCode(X_ADMIN, 'XSCH');
await rejectsWith(setCode(IDS.teacher, 'TEACH1'), '42501', 'teacher cannot set the School Code');
await rejectsWith(setCode(IDS.admin, 'a!'), '22023', 'invalid School Code is refused');
check((await asUser(IDS.teacher, 'select code from public.school_login_codes')).length === 1, 'a school member reads only their own School Code');
await rejectsWith(asRole('anon', `select public.resolve_login_id('RVX01','T-1','x')`), '42501', 'anon cannot call the resolver');
await rejectsWith(asUser(IDS.teacher, `select public.resolve_login_id('RVX01','T-1','x')`), '42501', 'signed-in users cannot call the resolver');

// --- Assign Login IDs
const a1 = await assign(IDS.admin, IDS.teacher, 't-1001');
check(a1.login_id === 'T-1001' && a1.previous === null, 'admin assigns a Teacher Login ID');
await assign(IDS.admin, IDS.student, 'S-2001');
check((await q(`select 1 from public.audit_logs where action='LOGIN_ID_ASSIGNED' and record_id=$1`, [IDS.teacher])).length === 1, 'assignment is audited');
const again = await assign(IDS.admin, IDS.teacher, 'T-1001');
check(again.previous === 'T-1001', 're-assigning the same ID is idempotent');
check((await q(`select 1 from public.audit_logs where action='LOGIN_ID_ASSIGNED' and record_id=$1`, [IDS.teacher])).length === 1, 'an unchanged re-assignment adds no audit row');
await rejectsWith(assign(IDS.admin, IDS.student, 'T-1001'), '23505', 'the same Login ID cannot be used twice in one school');
await assign(X_ADMIN, X_TEACHER, 'T-1001');
check(true, 'the same Login ID can exist in another school');
await rejectsWith(assign(IDS.admin, IDS.principal, 'PR-1'), '23514', 'principal accounts do not get Login IDs (email + MFA only)');
const p1 = await assign(IDS.admin, IDS.parent, 'P-1');
check(p1.login_id === 'P-1', 'parent accounts can get a Login ID');
await rejectsWith(assign(IDS.admin, X_TEACHER, 'T-9'), 'P0002', "admin cannot assign an ID to another school's account");
await rejectsWith(assign(IDS.teacher, IDS.student, 'S-9'), '42501', 'teacher cannot assign Login IDs');
await rejectsWith(assign(IDS.admin, IDS.student, 'bad id'), '22023', 'Login ID with a space is refused');
await rejectsWith(asUser(IDS.admin, `insert into public.account_login_ids(user_id,school_id,login_id) values ($1,$2,'HACK')`, [IDS.parent, SCHOOL]), '42501',
  'no direct inserts into account_login_ids');
check((await asUser(IDS.student, 'select login_id from public.account_login_ids')).map((r) => r.login_id).join() === 'S-2001', 'a student sees only their own Login ID');
check((await asUser(X_ADMIN, 'select login_id from public.account_login_ids')).length === 1, "another school's admin sees only their school's IDs");
await db.query('update public.profiles set deactivated_at=now() where id=$1', [IDS.admin]);
await rejectsWith(assign(IDS.admin, IDS.student, 'S-3'), '42501', 'deactivated admin cannot assign');
await db.query('update public.profiles set deactivated_at=null where id=$1', [IDS.admin]);

// --- Resolve (service role)
const email = (await q('select email from auth.users where id=$1', [IDS.teacher]))[0].email;
const r1 = await resolve('rvx01', 't-1001');
check(r1.status === 'ok' && r1.user_id === IDS.teacher && r1.email === email, 'School Code + Login ID resolves to the right account (case-insensitive)');
const rx = await resolve('XSCH', 'T-1001');
check(rx.status === 'ok' && rx.user_id === X_TEACHER, 'the same Login ID in another school resolves to that school only');
const rp = await resolve('RVX01', 'P-1');
check(rp.status === 'ok' && rp.user_id === IDS.parent, 'a parent Login ID resolves to the parent account');
const neg = [await resolve('RVX01', 'NOPE'), await resolve('ZZZ99', 'T-1001'), await resolve('', ''), await resolve('RVX01', 'T-1001\' or 1=1 --')];
check(neg.every((r) => r.status === 'not_found' && !('email' in r) && !('user_id' in r)), 'unknown code, unknown ID, empty and injection-shaped input all return the same not_found');
await db.query('update public.profiles set deactivated_at=now() where id=$1', [IDS.student]);
check((await resolve('RVX01', 'S-2001')).status === 'not_found', 'a deactivated account resolves as not_found');
await db.query('update public.profiles set deactivated_at=null where id=$1', [IDS.student]);
check(JSON.stringify(Object.keys(neg[0]).sort()) === JSON.stringify(Object.keys((await resolve('RVX01', 'S-404', 'client-z')))), 'not_found responses have an identical shape');
check((await q('select bucket from public.login_lookup_limits')).every((r) => /^[0-9a-f]{64}$/.test(r.bucket)), 'throttle stores only hashes');
check((await q(`select 1 from public.login_lookup_limits where bucket ilike '%T-1001%' or bucket ilike '%RVX01%'`)).length === 0, 'no raw identifiers in the throttle table');

// --- Rate limits
await resetLimits();
let limited = 0;
for (let i = 0; i < 12; i++) if ((await resolve('RVX01', 'T-1001', `c-${i}`)).status === 'limited') limited++;
check(limited === 2, 'the 11th and 12th lookups of one School Code + Login ID within 15 minutes are limited');
await resetLimits();
let clientLimited = 0;
for (let i = 0; i < 32; i++) if ((await resolve('RVX01', `ID-${i}`, 'one-client')).status === 'limited') clientLimited++;
check(clientLimited === 2, 'one client is limited after 30 lookups across different IDs');
check((await resolve('RVX01', 'T-1001', 'other-client')).status === 'ok', 'another client is not affected');
await db.query(`update public.login_lookup_limits set window_start = window_start - interval '16 minutes'`);
check((await resolve('RVX01', 'ID-5', 'one-client')).status === 'not_found', 'the limit clears after 15 minutes');

// --- Release and cascade
check((await asUser(IDS.admin, 'select public.release_login_id($1) as r', [IDS.student]))[0].r === true, 'admin releases a Login ID');
await resetLimits();
check((await resolve('RVX01', 'S-2001')).status === 'not_found', 'a released Login ID no longer resolves');
check((await asUser(X_ADMIN, 'select public.release_login_id($1) as r', [IDS.teacher]))[0].r === false, "another school's admin cannot release this school's ID");
await rejectsWith(asUser(IDS.teacher, 'select public.release_login_id($1)', [IDS.teacher]), '42501', 'teacher cannot release IDs');

finish('login ids');
