// Parent-student link RPCs (migration 22). Run: node validation/parent_links.test.mjs
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const ADMIN = IDS.admin;
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const link = (uid, parent, student) => asUser(uid, `select public.link_parent_student($1,$2) as r`, [parent, student]).then((r) => r[0].r);
const unlink = (uid, id) => asUser(uid, `select public.unlink_parent_student($1)`, [id]);

// fixtures: a second parent, a deactivated parent, a second school's admin and student
const P2 = '00000000-0000-0000-0000-0000000000a2';
const P_OFF = '00000000-0000-0000-0000-0000000000a3';
const X_ADMIN = '00000000-0000-0000-0000-0000000000f1';
for (const [id, e] of [[P2, 'p2@test'], [P_OFF, 'poff@test'], [X_ADMIN, 'x@test']]) await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, e]);
await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email,deactivated_at) values
  ($1,$3,$4,'PARENT','Second Parent','p2@test',null), ($2,$3,$4,'PARENT','Off Parent','poff@test',now())`, [P2, P_OFF, SCHOOL, SESSION]);
await db.query(`insert into public.schools(id,name) values ('sch_x','X')`);
await db.query(`insert into public.academic_sessions(id,school_id,name) values ('ses_x','sch_x','2026')`);
await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,'sch_x','ses_x','ADMIN','X Admin','x@test')`, [X_ADMIN]);
const students = await q(`select id from public.students where school_id=$1 and session_id=$2 order by id limit 3`, [SCHOOL, SESSION]);
const S1 = students[0].id;

await db.query(`delete from public.parent_student_links where student_id=$1`, [S1]);
const r1 = await link(ADMIN, IDS.parent, S1);
check(r1.created === true && r1.student_id === S1, 'admin links a parent to a student');
const r2 = await link(ADMIN, IDS.parent, S1);
check(r2.created === false && r2.id === r1.id, 'linking again is idempotent');
check((await q(`select 1 from public.parent_student_links where parent_id=$1 and student_id=$2`, [IDS.parent, S1])).length === 1, 'exactly one link row exists');
check((await asUser(IDS.parent, `select student_id from public.parent_student_links where student_id=$1`, [S1])).length === 1, 'the parent can see the link');
check((await q(`select 1 from public.audit_logs where action='PARENT_LINKED' and record_id=$1`, [r1.id])).length === 1, 'link is audited');

await rejectsWith(link(ADMIN, IDS.teacher, S1), '23514', 'a teacher account cannot be linked as a parent');
await rejectsWith(link(ADMIN, P_OFF, S1), '23514', 'a deactivated parent cannot be linked');
await rejectsWith(link(ADMIN, X_ADMIN, S1), '23514', "another school's account cannot be linked");
await rejectsWith(link(ADMIN, IDS.parent, 'no_such_student'), '23514', 'unknown student is refused');
await rejectsWith(link(IDS.teacher, P2, S1), '42501', 'teacher cannot link');
await rejectsWith(link(IDS.parent, IDS.parent, S1), '42501', 'parent cannot link themselves');
await rejectsWith(link(X_ADMIN, IDS.parent, S1), '23514', "another school's admin cannot link this school's parent to this school's student");
await db.query('update public.profiles set deactivated_at=now() where id=$1', [ADMIN]);
await rejectsWith(link(ADMIN, P2, S1), '42501', 'deactivated admin cannot link');
await db.query('update public.profiles set deactivated_at=null where id=$1', [ADMIN]);

// limits
const many = (await q(`select id from public.students where school_id=$1 and session_id=$2`, [SCHOOL, SESSION])).map((r) => r.id);
await db.query(`delete from public.parent_student_links where parent_id=$1`, [P2]);
let extra = 0;
for (let i = 0; i < 12; i++) {
  const sid = `lim_${i}`;
  await db.query(`insert into public.students(id,school_id,session_id,section_id,payload) select $1,school_id,session_id,section_id,('{"name":"Limit Child","admissionNumber":"L'||$1::text||'"}')::jsonb from public.students where id=$2`, [sid, many[0]]);
  extra++;
  await link(ADMIN, P2, sid);
}
await db.query(`insert into public.students(id,school_id,session_id,section_id,payload) select 'lim_13',school_id,session_id,section_id,'{"name":"Limit Child","admissionNumber":"L13"}'::jsonb from public.students where id=$1`, [many[0]]);
await rejectsWith(link(ADMIN, P2, 'lim_13'), '23514', 'a parent account cannot link more than 12 students');

// unlink
await rejectsWith(unlink(X_ADMIN, r1.id), 'P0002', "another school's admin cannot unlink");
await rejectsWith(unlink(IDS.parent, r1.id), '42501', 'parent cannot unlink');
await unlink(ADMIN, r1.id);
check((await q(`select 1 from public.parent_student_links where id=$1`, [r1.id])).length === 0, 'admin unlinks');
check((await q(`select 1 from public.audit_logs where action='PARENT_UNLINKED' and record_id=$1`, [r1.id])).length === 1, 'unlink is audited');
check((await asUser(IDS.parent, `select 1 from public.parent_student_links where student_id=$1`, [S1])).length === 0, 'the parent loses sight of the student after unlink');
void extra;
finish('Parent links test');
