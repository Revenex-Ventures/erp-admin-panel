// Communication workflow, panel <-> Android, at the database level.
// Run: node validation/communication.test.mjs
//   1. A notice the panel writes (write_notice) is delivered to exactly the targeted audience's
//      inbox (notifications), the same rows the Android app reads.
//   2. A leave the Android teacher files (request_leave) notifies the school's admins; the panel's
//      decision (decide_leave) notifies the applicant and is audited.
//   3. Read tracking: each recipient can mark only their own notifications read.
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const inbox = async (uid, key) => Number((await asUser(uid, `select count(*) c from public.notifications where event_key like $1`, [key]))[0].c);

// --- 1. audience targeting ---
const audiences = [
  ['n_teachers', 'Teachers', null, { teacher: 1, student: 0, parent: 0 }],
  ['n_guardians', 'Guardians', null, { teacher: 0, student: 0, parent: 1 }],
  ['n_students', 'Students', null, { teacher: 0, student: 1, parent: 0 }],
  ['n_class', 'Class', 'demo_10a', { teacher: 1, student: 1, parent: 1 }],
  ['n_all', 'All School', null, { teacher: 1, student: 1, parent: 1 }],
];
for (const [id, aud, sec, expect] of audiences) {
  await asUser(IDS.principal, `select public.write_notice($1, $2::jsonb, $3, $4, 0)`,
    [id, JSON.stringify({ title: `Notice for ${aud}`, content: 'Synthetic communication test', category: 'CIRCULAR' }), aud, sec]);
  for (const [who, n] of Object.entries(expect)) {
    check((await inbox(IDS[who], `notice:${id}:%`)) === n, `${aud} notice: ${who} inbox has ${n}`);
  }
  check((await inbox(IDS.admin, `notice:${id}:%`)) === 1, `${aud} notice: admin inbox has a copy`);
  const visibleToParent = (await asUser(IDS.parent, `select count(*) c from public.notices where id=$1`, [id]))[0].c;
  check(Number(visibleToParent) === expect.parent, `${aud} notice: parent can${expect.parent ? '' : 'not'} read the notice row`);
}
// Editing creates one new inbox event per recipient (version 2), never duplicates of version 1.
await asUser(IDS.principal, `select public.write_notice('n_teachers', $1::jsonb, 'Teachers', null, 1)`,
  [JSON.stringify({ title: 'Notice for Teachers (updated)', content: 'Synthetic communication test', category: 'CIRCULAR' })]);
check((await inbox(IDS.teacher, 'notice:n_teachers:%')) === 2, 'edited notice: teacher gets one event per version');
await rejectsWith(asUser(IDS.principal, `select public.write_notice('n_teachers', $1::jsonb, 'Teachers', null, 1)`,
  [JSON.stringify({ title: 'Stale edit', content: 'x', category: 'CIRCULAR' })]), '23514', 'stale notice version is refused (no lost update)');
await rejectsWith(asUser(IDS.teacher, `select public.write_notice('n_teacher_own', $1::jsonb, 'All School', null, 0)`,
  [JSON.stringify({ title: 'Teacher notice', content: 'x', category: 'CIRCULAR' })]), '42501', 'a teacher cannot publish a school notice');

// --- 2. leave round trip ---
const today = (await db.query(`select (now() at time zone 'Asia/Kolkata')::date + 3 as d`)).rows[0].d.toISOString().slice(0, 10);
await asUser(IDS.teacher, `select public.request_leave('lv_comm', 'Casual Leave', $1::date, $1::date, 'Family function')`, [today]);
check((await inbox(IDS.admin, 'leave:lv_comm:%')) === 1, 'Android leave request reaches the admin inbox');
check((await inbox(IDS.principal, 'leave:lv_comm:%')) === 1, 'Android leave request reaches the principal inbox');
await asUser(IDS.admin, `select public.decide_leave('lv_comm', 'APPROVED', 'Approved, enjoy')`);
const st = (await db.query(`select payload->>'status' s, payload->>'approverRemark' r from public.leave_requests where id='lv_comm'`)).rows[0];
check(st.s === 'APPROVED' && st.r === 'Approved, enjoy', 'decision is stored on the leave row the app reads');
const note = (await asUser(IDS.teacher, `select title, message from public.notifications where recipient_id=$1 and title ilike 'Leave%approved%'`, [IDS.teacher]));
check(note.length >= 1, `applicant is notified of the decision (${note[0]?.title})`);
const aud = (await db.query(`select count(*) c from public.audit_logs where table_name='leave_requests' and record_id='lv_comm'`)).rows[0].c;
check(Number(aud) >= 2, 'request and decision are both audited');
await rejectsWith(asUser(IDS.admin, `select public.decide_leave('lv_comm', 'REJECTED', 'second thoughts')`), '23514', 'a decided leave cannot be decided again');
await rejectsWith(asUser(IDS.teacher, `select public.decide_leave('lv_comm', 'APPROVED', 'self')`), '42501', 'a teacher cannot decide leave');

// --- 3. read tracking ---
const [mine] = await asUser(IDS.teacher, `select id from public.notifications where recipient_id=$1 and not is_read limit 1`, [IDS.teacher]);
await asUser(IDS.teacher, `update public.notifications set is_read=true where id=$1`, [mine.id]);
check((await db.query(`select is_read from public.notifications where id=$1`, [mine.id])).rows[0].is_read === true, 'recipient marks own notification read');
const [adminRow] = (await db.query(`select id from public.notifications where recipient_id=$1 and not is_read limit 1`, [IDS.admin])).rows;
await asUser(IDS.teacher, `update public.notifications set is_read=true where id=$1`, [adminRow.id]);
check((await db.query(`select is_read from public.notifications where id=$1`, [adminRow.id])).rows[0].is_read === false, "a user cannot mark someone else's notification read");
await rejectsWith(asUser(IDS.teacher, `update public.notifications set title='forged' where id=$1`, [mine.id]), '42501', 'only is_read is writable');
const unread = await asUser(IDS.admin, `select count(*) c from public.notifications where not is_read`);
await asUser(IDS.admin, `update public.notifications set is_read=true where recipient_id=$1 and not is_read`, [IDS.admin]);
check(Number((await asUser(IDS.admin, `select count(*) c from public.notifications where not is_read`))[0].c) === 0 && Number(unread[0].c) > 0, 'mark-all-read clears the admin inbox');
check(SCHOOL && SESSION, 'scoped to the synthetic demo school');

finish('communication: notices, leave, notifications');
