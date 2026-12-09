// Fee publication approval (migration 19). Run: node validation/fee_publication.test.mjs
import { bootstrap, IDS, SCHOOL, check, rejectsWith, finish, pass } from './lib/harness.mjs';

const { db, asUser, adminFiles } = await bootstrap();
check(adminFiles.some((f) => f.includes('fee_publication_approval')), `migration applied (${adminFiles.length} admin migrations)`);

await db.query(`insert into public.academic_sessions(id, school_id, name) values ('demo_2027', $1, '2027-28')`, [SCHOOL]);

// Drafts for next year, copied from the current session.
const copied = (await asUser(IDS.admin, `select public.copy_fee_structure('demo_2027') as r`))[0].r;
check(copied.copied > 0, `copy_fee_structure created ${copied.copied} drafts`);

// Enrol one student in the target session so publish has something to map.
const draft = (await db.query(`select payload from public.fee_structure_drafts where session_id='demo_2027' order by created_at limit 1`)).rows[0].payload;
await db.query(`insert into public.classes(id, school_id, session_id, grade) values ('c27', $1, 'demo_2027', '10')`, [SCHOOL]);
await db.query(`insert into public.sections(id, school_id, session_id, class_id, division) values ('s27', $1, 'demo_2027', 'c27', 'A')`, [SCHOOL]);
await db.query(`insert into public.students(id, school_id, session_id, section_id, payload) values ('stu_27_1', $1, 'demo_2027', 's27', $2::jsonb)`,
  [SCHOOL, JSON.stringify({ name: draft.studentName, admissionNumber: draft.admissionNumber, division: 'A' })]);

const publish = () => asUser(IDS.admin, `select public.publish_fee_structure('demo_2027') as r`);
const approve = (id = IDS.admin) => asUser(id, `select public.approve_fee_publication('demo_2027', 'test approval') as r`);
const feeCount = async () => Number((await db.query(`select count(*) c from public.fee_records where session_id='demo_2027'`)).rows[0].c);

// 1. No approval: publish refused, nothing billed.
await rejectsWith(publish(), '42501', 'publish without approval is denied (42501)');
check((await feeCount()) === 0, 'no fee records created by the refused publish');

// 2. Role and deactivation checks on approve / publish.
await rejectsWith(asUser(IDS.teacher, `select public.approve_fee_publication('demo_2027','x')`), '42501', 'teacher cannot approve');
await rejectsWith(asUser(IDS.parent, `select public.publish_fee_structure('demo_2027')`), '42501', 'parent cannot publish');
await db.query('update public.profiles set deactivated_at=now() where id=$1', [IDS.admin]);
await rejectsWith(approve(), '42501', 'deactivated admin cannot approve');
await db.query('update public.profiles set deactivated_at=null where id=$1', [IDS.admin]);

// 3. Input validation.
await rejectsWith(asUser(IDS.admin, `select public.approve_fee_publication('no_such_session','x')`), '23514', 'unknown session rejected');
await rejectsWith(asUser(IDS.admin, `select public.approve_fee_publication('demo_2026','x')`), '23514', 'session with no drafts rejected');

// 4. Direct table access is closed to clients.
await rejectsWith(asUser(IDS.admin, `select * from public.fee_publication_approvals`), '42501', 'approvals table is not readable by clients');
await rejectsWith(asUser(IDS.admin, `insert into public.fee_publication_approvals(school_id,session_id,approved_by,expires_at) values ('${SCHOOL}','demo_2027','${IDS.admin}', now()+interval '1 day')`), '42501', 'approval cannot be forged by direct insert');
await rejectsWith(asUser(IDS.admin, `select public.publish_fee_structure_unchecked('demo_2027')`), '42501', 'unchecked publish is not callable');

// 5. Approve, then publish exactly once.
const ap = (await approve())[0].r;
const hours = (await db.query(`select extract(epoch from (expires_at-approved_at))/3600 h from public.fee_publication_approvals where id=$1`, [ap.approval_id])).rows[0].h;
check(Number(hours) === 24, 'approval window is 24 hours');
const st = (await asUser(IDS.admin, `select public.fee_publication_status('demo_2027') as r`))[0].r;
check(st.approved === true && st.approval_id === ap.approval_id, 'status reports the open approval');
const pub = (await publish())[0].r;
check(pub.published === 1 && pub.approval_id === ap.approval_id, 'publish with approval succeeds and creates the mapped record');
check((await feeCount()) === 1, 'exactly one fee record exists for the new session');
const rec = (await db.query(`select payload from public.fee_records where session_id='demo_2027'`)).rows[0].payload;
check(rec.paidAmount === 0 && rec.transactions.length === 0, 'published record starts with no payment state');
await rejectsWith(publish(), '42501', 'approval is single-use: second publish denied');
const st2 = (await asUser(IDS.admin, `select public.fee_publication_status('demo_2027') as r`))[0].r;
check(st2.approved === false, 'status shows no open approval after use');

// 6. Audit trail.
const audits = (await db.query(`select action from public.audit_logs where action like 'FEE_PUBLICATION_%' order by created_at`)).rows.map((r) => r.action);
check(audits.includes('FEE_PUBLICATION_APPROVED') && audits.includes('FEE_PUBLICATION_CONSUMED'), `audit rows written (${audits.join(', ')})`);

// 7. Expiry and revocation. Fresh drafts need a new target: reset one draft to DRAFT.
await db.query(`update public.fee_structure_drafts set status='DRAFT', published_at=null where session_id='demo_2027'`);
await approve();
await db.query(`update public.fee_publication_approvals set approved_at=now()-interval '2 days', expires_at=now()-interval '1 day' where consumed_at is null`);
await rejectsWith(publish(), '42501', 'expired approval is refused');
await approve();
await asUser(IDS.admin, `select public.revoke_fee_publication('demo_2027')`);
await rejectsWith(publish(), '42501', 'revoked approval is refused');

// 8. A new approval supersedes the previous open one.
await approve(); await approve();
const open = Number((await db.query(`select count(*) c from public.fee_publication_approvals where consumed_at is null and revoked_at is null and expires_at>now()`)).rows[0].c);
check(open === 1, 'only one open approval per session');

// 9. A publish that fails keeps the approval unconsumed (all-or-nothing).
await db.query(`create or replace function public.publish_fee_structure_unchecked(p_session text) returns jsonb language plpgsql as $$ begin raise exception 'boom' using errcode='P0001'; end $$`);
await rejectsWith(publish(), 'P0001', 'failing publish raises');
const still = Number((await db.query(`select count(*) c from public.fee_publication_approvals where consumed_at is null and revoked_at is null and expires_at>now()`)).rows[0].c);
check(still === 1, 'approval is not consumed when publish fails');
pass('done');
finish('Fee publication approval test');
