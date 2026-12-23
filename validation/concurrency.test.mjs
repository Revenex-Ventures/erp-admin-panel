// Concurrency on a real PostgreSQL server with separate connections.
// Run: node validation/concurrency.test.mjs
// Each call below runs in its own transaction on its own pooled connection and all
// are released together. Covers admission numbers, double finalization, rollback,
// manual numbers, fee publication approval and counter-payment idempotency.
import { startPg, IDS, SCHOOL, SESSION } from './lib/pgharness.mjs';
import { check, finish } from './lib/harness.mjs';

const db = await startPg();
const { asUser, q } = db;
try {
  const ADMIN = IDS.admin;
  const section = (await q(`select id, class_id from public.sections where school_id=$1 and session_id=$2 limit 1`, [SCHOOL, SESSION]))[0];
  const call = (sql, params) => asUser(ADMIN, sql, params).then((r) => ({ ok: true, rows: r })).catch((e) => ({ ok: false, code: e.code, message: e.message }));
  async function approvedApp(name, index) {
    const app = (await asUser(ADMIN, `select public.create_admission_application($1::jsonb) as r`, [JSON.stringify({
      applicant: { name, dob: '2015-01-02' }, guardians: [{ relation: 'Father', name: 'Parent ' + index, phone: '98000' + String(10000 + index) }], requested_class_id: section.class_id,
    })]))[0].r;
    await asUser(ADMIN, `select public.submit_admission_application($1,$2)`, [app.id, app.version]);
    const approved = (await asUser(ADMIN, `select public.review_admission_application($1,'APPROVED','ok',$2,$3) as r`, [app.id, section.id, app.version + 1]))[0].r;
    return approved;
  }
  const finalize = (a, parents = []) => call(`select public.finalize_admission($1,0,$2::uuid[],$3) as r`, [a.id, parents, a.version]);

  // ---- 1. many different applications finalized at the same instant
  const N = 10;
  const apps = [];
  for (let i = 0; i < N; i++) apps.push(await approvedApp(`Concurrent Child ${i}`, i));
  const results = await Promise.all(apps.map((a) => finalize(a)));
  check(results.every((r) => r.ok), `${N} simultaneous enrollments on ${N} connections all succeeded`);
  const nums = (await q(`select admission_number n from public.admission_applications where status='ENROLLED' and school_id=$1 order by n`, [SCHOOL])).map((r) => r.n);
  check(nums.length === N && new Set(nums).size === N, `${N} distinct admission numbers issued (${nums[0]} to ${nums.at(-1)})`);
  const expected = Array.from({ length: N }, (_, i) => `ADM-${String(i + 1).padStart(5, '0')}`);
  check(JSON.stringify(nums) === JSON.stringify(expected), 'numbers are gap-free and in sequence');
  const rolls = (await q(`select (s.payload->>'rollNumber')::int r from public.students s join public.admission_applications a on a.student_id=s.id where a.school_id=$1`, [SCHOOL])).map((r) => r.r);
  check(new Set(rolls).size === N, 'every new student got a different roll number');
  check((await q(`select count(*)::int c from public.students s where s.id like 'stu\\_%' and s.school_id=$1`, [SCHOOL]))[0].c === N, `exactly ${N} student rows were created`);
  check((await q(`select last_no from public.admission_counters where school_id=$1 and session_id=$2`, [SCHOOL, SESSION]))[0].last_no === N, 'the counter equals the number of enrollments');

  // ---- 2. the same application finalized by several connections at once
  const dup = await approvedApp('Double Click Child', 99);
  const dupResults = await Promise.all(Array.from({ length: 6 }, () => finalize(dup)));
  const wins = dupResults.filter((r) => r.ok);
  check(wins.length === 1, `one of 6 simultaneous attempts on the same application won (${wins.length})`);
  check(dupResults.filter((r) => !r.ok).every((r) => ['PT409','40001','23514'].includes(r.code)), `the others were refused cleanly (${[...new Set(dupResults.filter((r) => !r.ok).map((r) => r.code))].join(', ')})`);
  check((await q(`select count(*)::int c from public.students where id=$1`, ['stu_' + dup.id.replace(/-/g, '')]))[0].c === 1, 'only one student row exists for that application');
  check((await q(`select last_no from public.admission_counters where school_id=$1 and session_id=$2`, [SCHOOL, SESSION]))[0].last_no === N + 1, 'only one number was consumed');

  // ---- 3. failures in the middle roll back without burning numbers
  const mixed = [];
  for (let i = 0; i < 6; i++) mixed.push(await approvedApp(`Mixed Child ${i}`, 200 + i));
  const before = (await q(`select last_no from public.admission_counters where school_id=$1 and session_id=$2`, [SCHOOL, SESSION]))[0].last_no;
  const mixedResults = await Promise.all(mixed.map((a, i) => finalize(a, i % 2 === 0 ? [] : [IDS.teacher])));
  const okCount = mixedResults.filter((r) => r.ok).length;
  check(okCount === 3 && mixedResults.filter((r) => !r.ok).every((r) => r.code === '23514'), 'the 3 enrollments with an invalid parent link failed and the 3 valid ones succeeded');
  const after = (await q(`select last_no from public.admission_counters where school_id=$1 and session_id=$2`, [SCHOOL, SESSION]))[0].last_no;
  check(after === before + 3, 'failed enrollments did not consume admission numbers');
  const failedIds = mixed.filter((_, i) => i % 2 === 1).map((a) => 'stu_' + a.id.replace(/-/g, ''));
  check((await q(`select count(*)::int c from public.students where id = any($1)`, [failedIds]))[0].c === 0, 'no student row was left behind by a failed enrollment');
  check((await q(`select count(*)::int c from public.admission_applications where id = any($1) and status='APPROVED'`, [mixed.filter((_, i) => i % 2 === 1).map((a) => a.id)]))[0].c === 3, 'failed applications are still APPROVED and can be retried');
  const all = (await q(`select admission_number n from public.admission_applications where admission_number is not null and school_id=$1`, [SCHOOL])).map((r) => r.n);
  check(new Set(all).size === all.length, 'all admission numbers in the school are still unique');

  // ---- 4. a manual number appears while enrollments are racing
  const next = after + 1;
  const manual = `ADM-${String(next).padStart(5, '0')}`;
  await q(`insert into public.students(id,school_id,session_id,section_id,payload) values ('manual_race',$1,$2,$3,$4::jsonb)`, [SCHOOL, SESSION, section.id, JSON.stringify({ name: 'Manual Student', admissionNumber: manual, rollNumber: 1 })]);
  const racers = [];
  for (let i = 0; i < 4; i++) racers.push(await approvedApp(`Race Child ${i}`, 300 + i));
  const raceResults = await Promise.all(racers.map((a) => finalize(a)));
  check(raceResults.every((r) => r.ok), 'enrollments succeed around a manually entered number');
  const raceNums = (await q(`select admission_number n from public.admission_applications where id = any($1)`, [racers.map((a) => a.id)])).map((r) => r.n);
  check(!raceNums.includes(manual) && new Set(raceNums).size === 4, `the manual number ${manual} was skipped and the 4 new numbers are distinct`);

  // ---- 5. two direct enrollments with the same admission number
  const same = await Promise.all([0, 1, 2].map((i) => call(`select public.enroll_student($1,$2,$3::jsonb,0)`, ['dup_enrol_' + i, section.id, JSON.stringify({ name: 'Same Number Child', admissionNumber: 'MANUAL-SAME-1', rollNumber: 5 + i })])));
  check(same.filter((r) => r.ok).length === 1 && same.filter((r) => !r.ok).every((r) => r.code === '23505'), 'of 3 simultaneous enrollments with one admission number exactly one succeeds (unique index, 23505)');

  // ---- 6. fee publication approval is single use under a race
  await q(`insert into public.academic_sessions(id, school_id, name) values ('race_2027', $1, '2027-28') on conflict do nothing`, [SCHOOL]);
  await asUser(ADMIN, `select public.copy_fee_structure('race_2027')`);
  await q(`insert into public.classes(id,school_id,session_id,grade) values ('race_c',$1,'race_2027','10') on conflict do nothing`, [SCHOOL]);
  await q(`insert into public.sections(id,school_id,session_id,class_id,division) values ('race_s',$1,'race_2027','race_c','A') on conflict do nothing`, [SCHOOL]);
  const draft = (await q(`select payload from public.fee_structure_drafts where session_id='race_2027' limit 1`))[0];
  await q(`insert into public.students(id,school_id,session_id,section_id,payload) values ('race_stu',$1,'race_2027','race_s',$2::jsonb)`, [SCHOOL, JSON.stringify({ name: draft.payload.studentName, admissionNumber: draft.payload.admissionNumber, division: 'A' })]);
  await asUser(ADMIN, `select public.approve_fee_publication('race_2027','race')`);
  const pubs = await Promise.all(Array.from({ length: 5 }, () => call(`select public.publish_fee_structure('race_2027') as r`)));
  check(pubs.filter((r) => r.ok).length === 1, `one of 5 simultaneous publishes used the approval (${pubs.filter((r) => r.ok).length})`);
  check(pubs.filter((r) => !r.ok).every((r) => r.code === '42501'), 'the others were refused with 42501');
  check((await q(`select count(*)::int c from public.fee_records where session_id='race_2027'`))[0].c === 1, 'fee records were created once');
  check((await q(`select count(*)::int c from public.fee_publication_approvals where consumed_at is not null and session_id='race_2027'`))[0].c === 1, 'the approval was consumed exactly once');

  // ---- 7. counter payment retried on many connections with one client id
  const fee = (await q(`select id, payload from public.fee_records where school_id=$1 and session_id=$2 and (payload->>'totalFee')::bigint - (payload->>'paidAmount')::bigint > 100000 limit 1`, [SCHOOL, SESSION]))[0];
  const paidBefore = Number(fee.payload.paidAmount);
  const cid = '99999999-0000-0000-0000-000000000001';
  const pays = await Promise.all(Array.from({ length: 6 }, () => call(`select public.record_offline_payment($1,50000,'CASH',null,'retry',$2::uuid) as r`, [fee.id, cid])));
  check(pays.filter((r) => r.ok).length >= 1, 'at least one retry returned a receipt');
  check((await q(`select count(*)::int c from public.offline_fee_receipts where fee_id=$1 and client_request_id=$2`, [fee.id, cid]))[0].c === 1, 'six simultaneous retries with one client id created exactly one receipt');
  const paidAfter = Number((await q(`select payload->>'paidAmount' p from public.fee_records where id=$1`, [fee.id]))[0].p);
  check(paidAfter === paidBefore + 50000, `the balance moved once (${paidBefore} to ${paidAfter})`);

  // Two administrators concurrently trying to deactivate each other must not
  // strand the tenant. Recheck the actor after taking the per-school lock.
  async function service(sql, params) {
    const c = await db.pool.connect();
    try {
      await c.query('begin'); await c.query('set local role service_role');
      const result = await c.query(sql, params); await c.query('commit');
      return { ok: true, rows: result.rows };
    } catch (error) { await c.query('rollback'); return { ok: false, code: error.code }; }
    finally { c.release(); }
  }
  const reservations = await Promise.all(Array.from({ length: 8 }, () => service(
    "select public.reserve_razorpay_order_authorized($1,$2,'rzp_test_race','aal1') r", [fee.id, IDS.parent])));
  check(reservations.every(r => r.ok), 'eight concurrent online reservation retries succeed');
  const reservation = reservations[0].rows[0].r;
  check(new Set(reservations.map(r => r.rows[0].r.id)).size === 1 && reservations.filter(r => r.rows[0].r.new_reservation).length === 1, 'online reservation retries create exactly one pending order');
  await service("select public.bind_razorpay_order($1,'order_Race')", [reservation.id]);
  const settlements = await Promise.all(Array.from({ length: 8 }, () => service(
    "select public.settle_razorpay_payment($1,'pay_Race',$2,'INR','captured',true) r", [reservation.id, reservation.amount])));
  check(settlements.every(r => r.ok), 'eight concurrent captured-webhook retries return a receipt');
  check((await q('select count(*)::int n from public.fee_payment_receipts where order_id=$1', [reservation.id]))[0].n === 1, 'concurrent webhook settlement creates one receipt');
  check((await q('select count(*)::int n from public.payment_events where order_id=$1', [reservation.id]))[0].n === 1, 'concurrent webhook settlement creates one event ledger entry');
  const finalFee = (await q('select payload from public.fee_records where id=$1', [fee.id]))[0].payload;
  check(finalFee.paidAmount === finalFee.totalFee, 'concurrent online settlement credits exactly the remaining balance');
  const capturedReceipt = (await q('select id from public.fee_payment_receipts where order_id=$1', [reservation.id]))[0].id;
  const refundAmount = Math.floor(reservation.amount * 0.75);
  const refundRace = await Promise.all([0, 1].map(i => call(
    "select public.request_fee_refund($1,$2,'Concurrency test refund',$3::uuid) r", [capturedReceipt, refundAmount, `22222222-0000-0000-0000-00000000000${i}`])));
  check(refundRace.filter(r => r.ok).length === 1 && refundRace.filter(r => !r.ok).every(r => r.code === '23514'), 'concurrent refund requests cannot over-reserve the captured payment');
  const refund = refundRace.find(r => r.ok).rows[0].r;
  await asUser(IDS.principal, 'select public.review_fee_refund($1,true)', [refund.id]);
  await service("select public.claim_fee_refund($1,$2,'aal2')", [refund.id, IDS.admin]);
  const refundReplays = await Promise.all(Array.from({ length: 8 }, () => service(
    "select public.record_fee_refund($1,'rfnd_Race','pay_Race',$2,'INR','processed') r", [refund.id, refund.amount])));
  check(refundReplays.every(r => r.ok), 'concurrent refund confirmation replays all return the same result');
  check(Number((await q("select payload->>'paidAmount' n from public.fee_records where id=$1", [fee.id]))[0].n) === finalFee.totalFee - refundAmount, 'concurrent refund confirmations reverse credit exactly once');

  await asUser(IDS.parent, "select public.register_push_device('race-device','ANDROID','com.revenex.erp','race-device-token-123456789012345')");
  await q("insert into public.notifications(school_id,session_id,recipient_id,title,message,category) select $1,$2,$3,'School','Private text','SYSTEM' from generate_series(1,10)", [SCHOOL, SESSION, IDS.parent]);
  const claims = await Promise.all(Array.from({ length: 4 }, () => service('select * from public.claim_push_deliveries(5)', [])));
  check(claims.every(r => r.ok), 'four simultaneous dispatchers claim without SQL failures');
  const deliveryIds = claims.flatMap(r => r.rows.map(row => row.delivery_id));
  check(deliveryIds.length === 10 && new Set(deliveryIds).size === 10, 'parallel push claims give each delivery to exactly one worker');

  const removals = await Promise.all([[IDS.admin, IDS.principal], [IDS.principal, IDS.admin]].map(
    ([actor, target]) => service("select public.set_account_access($1,$2,false,'aal2')", [actor, target])));
  check(removals.filter((r) => r.ok).length === 1, 'simultaneous mutual deactivation permits exactly one transition');
  check((await q("select count(*)::int n from public.profiles where school_id=$1 and role in ('ADMIN','PRINCIPAL') and deactivated_at is null", [SCHOOL]))[0].n === 1, 'concurrent deactivation always preserves an active administrator');

  const survivor = (await q("select id from public.profiles where school_id=$1 and role in ('ADMIN','PRINCIPAL') and deactivated_at is null", [SCHOOL]))[0].id;
  const burst = await Promise.all(Array.from({ length: 110 }, () => service('select public.reserve_account_request($1) r', [survivor])));
  check(burst.filter((r) => r.ok && r.rows[0].r === true).length === 100, '110 concurrent account requests consume exactly the 100-request quota');
} finally {
  await db.stop();
}
finish('Concurrency test (real PostgreSQL, separate connections)');
