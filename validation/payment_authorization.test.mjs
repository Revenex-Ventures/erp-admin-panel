// Payment authorization + multi-school test payments (migration 26).
// Run: node validation/payment_authorization.test.mjs
import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const ACCOUNTANT = '00000000-0000-0000-0000-000000000009';
const ALPHA_ADMIN = '00000000-0000-0000-0000-0000000000a1';

async function asService(sql, p = []) {
  await db.exec('begin');
  try {
    await db.exec('set local role service_role');
    const res = await db.query(sql, p);
    await db.exec('commit');
    return res.rows;
  } catch (err) {
    await db.exec('rollback');
    throw err;
  }
}
const rpc = (sql, p = []) => asService(sql, p).then((r) => r[0]);
const reserve = (fee, actor, key = 'rzp_test_demo') =>
  rpc("select public.reserve_razorpay_order_authorized($1,$2,$3,'aal2') as r", [fee, actor, key]).then((x) => x.r);

async function fee(id, { school = SCHOOL, session = SESSION, section = 'demo_10a', student = 'demo_student', total = 500000, paid = 0 } = {}) {
  await db.query(
    `insert into public.fee_records(id,school_id,session_id,section_id,student_id,payload)
     values ($1,$2,$3,$4,$5,$6::jsonb)`,
    [id, school, session, section, student, JSON.stringify({ studentName: `Student ${id}`, totalFee: total, paidAmount: paid })],
  );
}

// ---------------------------------------------------------------- fixtures
await db.query(`insert into auth.users(id,email) values ($1,'accountant@revenex.demo') on conflict do nothing`, [ACCOUNTANT]);
await db.query(
  `insert into public.profiles(id,school_id,session_id,role,name,email)
   values ($1,$2,$3,'ACCOUNTANT','Demo Accountant','accountant@revenex.demo') on conflict do nothing`,
  [ACCOUNTANT, SCHOOL, SESSION],
);

await db.query(`insert into public.schools(id,name) values ('sch_alpha','Alpha School')`);
await db.query(`insert into public.academic_sessions(id,school_id,name) values ('alpha_2026','sch_alpha','2026')`);
await db.query(`insert into public.classes(id,school_id,session_id,grade) values ('alpha_c','sch_alpha','alpha_2026','5')`);
await db.query(`insert into public.sections(id,school_id,session_id,class_id,division) values ('alpha_5a','sch_alpha','alpha_2026','alpha_c','A')`);
await db.query(`insert into public.students(id,school_id,session_id,section_id,payload) values ('alpha_s','sch_alpha','alpha_2026','alpha_5a','{}')`);
await db.query(`insert into auth.users(id,email) values ($1,'alpha@revenex.demo') on conflict do nothing`, [ALPHA_ADMIN]);
await db.query(
  `insert into public.profiles(id,school_id,session_id,role,name,email)
   values ($1,'sch_alpha','alpha_2026','ADMIN','Alpha Admin','alpha@revenex.demo') on conflict do nothing`,
  [ALPHA_ADMIN],
);

for (const id of ['fee_acc', 'fee_parent', 'fee_student', 'fee_principal', 'fee_admin', 'fee_badkey', 'fee_off']) await fee(id);
await fee('alpha_fee', { school: 'sch_alpha', session: 'alpha_2026', section: 'alpha_5a', student: 'alpha_s' });

check((await q(`select online_test_payments from public.school_payment_settings where school_id=$1`, [SCHOOL]))[0]?.online_test_payments === true,
  'demo tenant is opted in by the migration');

// ------------------------------------------------------- accountant is read-only
await rejectsWith(reserve('fee_acc', ACCOUNTANT), '42501', 'accountant cannot reserve a Razorpay order');
check((await q(`select 1 from public.razorpay_orders where fee_id='fee_acc'`)).length === 0, 'the denied accountant order was not written');

// ------------------------------------------------- payers and staff can still reserve
for (const [label, feeId, actor] of [
  ['parent', 'fee_parent', IDS.parent],
  ['student', 'fee_student', IDS.student],
  ['principal', 'fee_principal', IDS.principal],
  ['admin', 'fee_admin', IDS.admin],
]) {
  const r = await reserve(feeId, actor);
  check(r.new_reservation === true && r.fee_id === feeId && r.amount === 500000, `${label} can reserve a test order`);
}

// ------------------------------------------------------- opt-in and test-key gates
await rejectsWith(reserve('alpha_fee', ALPHA_ADMIN), '23514', 'a school without opt-in is refused');
await rejectsWith(reserve('fee_badkey', IDS.admin, 'rzp_live_abc'), '23514', 'a non-test key id is refused');
check((await q(`select 1 from public.razorpay_orders where fee_id in ('alpha_fee','fee_badkey')`)).length === 0,
  'rejected reservations wrote no orders');

// ------------------------------------------------- enroll a second school and settle there
await db.query(`insert into public.school_payment_settings(school_id,online_test_payments) values ('sch_alpha',true)`);
const alphaOrder = await reserve('alpha_fee', ALPHA_ADMIN);
check(alphaOrder.new_reservation === true, 'an opted-in non-demo school can reserve');
await rpc('select public.bind_razorpay_order($1,$2) as r', [alphaOrder.id, 'order_alpha1']);
const alphaReceipt = await rpc(
  `select public.settle_razorpay_payment($1,$2,$3,'INR','captured',true) as r`,
  [alphaOrder.id, 'pay_alpha1', alphaOrder.amount],
);
check(alphaReceipt.r.amount === alphaOrder.amount && alphaReceipt.r.payment_id === 'pay_alpha1',
  'an opted-in non-demo school can settle a captured payment');
check((await q(`select payload->>'paidAmount' as paid from public.fee_records where id='alpha_fee'`))[0].paid === '500000',
  'settlement updates the fee balance');
check((await q("select count(*)::int n from public.payment_events where payment_id='pay_alpha1' and event_type='CAPTURED'"))[0].n === 1, 'capture records an atomic event ledger entry');
check((await asUser(IDS.admin, "select count(*)::int n from public.payment_events where payment_id='pay_alpha1'"))[0].n === 0, 'event ledger does not expose another school');
await rejectsWith(asUser(ACCOUNTANT, "update public.payment_events set event_type='FAILED'"), '42501', 'accountant cannot rewrite payment event history');

// ------------------------------- a later opt-out must not strand a captured payment
await fee('alpha_fee2', { school: 'sch_alpha', session: 'alpha_2026', section: 'alpha_5a', student: 'alpha_s' });
const alphaOrder2 = await reserve('alpha_fee2', ALPHA_ADMIN);
await db.query(`update public.school_payment_settings set online_test_payments=false where school_id='sch_alpha'`);
await rpc('select public.bind_razorpay_order($1,$2) as r', [alphaOrder2.id, 'order_alpha2']);
const alphaReceipt2 = await rpc(
  `select public.settle_razorpay_payment($1,$2,$3,'INR','captured',true) as r`,
  [alphaOrder2.id, 'pay_alpha2', alphaOrder2.amount],
);
check(alphaReceipt2.r.payment_id === 'pay_alpha2', 'a captured payment is still recorded after the school opts out');

// ------------------------------------------------------- failure recording
const failOrder = await reserve('fee_off', IDS.admin);
await rpc('select public.bind_razorpay_order($1,$2) as r', [failOrder.id, 'order_fail1']);
const recorded = await rpc(
  `select public.record_razorpay_failure($1,$2,$3,'INR','failed',false) as r`,
  [failOrder.id, 'pay_fail1', failOrder.amount],
);
check(recorded.r === true, 'a failed test payment is recorded');
const again = await rpc(
  `select public.record_razorpay_failure($1,$2,$3,'INR','failed',false) as r`,
  [failOrder.id, 'pay_fail1', failOrder.amount],
);
check(again.r === false, 'the same failure event is deduplicated');
check((await q("select count(*)::int n from public.payment_events where payment_id='pay_fail1' and event_type='FAILED'"))[0].n === 1, 'duplicate failure creates one payment event');
check((await q(`select payload->>'paidAmount' as paid from public.fee_records where id='fee_off'`))[0].paid === '0',
  'a failed payment leaves the fee balance untouched');

// ------------------------------------------------------- settings table RLS
check((await asUser(IDS.principal, `select 1 from public.school_payment_settings`)).length === 1, 'principal can read the settings row');
check((await asUser(ACCOUNTANT, `select 1 from public.school_payment_settings`)).length === 1, 'accountant can read the settings row');
check((await asUser(IDS.teacher, `select 1 from public.school_payment_settings`)).length === 0, 'teacher cannot read the settings row');
await rejectsWith(
  asUser(IDS.admin, `update public.school_payment_settings set online_test_payments=true where school_id=$1`, [SCHOOL]),
  '42501',
  'authenticated staff cannot change the payment opt-in directly',
);

await rejectsWith(rpc("select public.reserve_razorpay_order_authorized('fee_badkey',$1,'rzp_test_demo','aal1')", [IDS.admin]), '42501', 'service execution cannot bypass original staff AAL1');
await rejectsWith(rpc("select public.reserve_razorpay_order_authorized('fee_badkey',$1,'rzp_test_demo',null)", [IDS.admin]), '42501', 'missing original assurance fails closed');
await rejectsWith(rpc("select public.reserve_razorpay_order('fee_badkey',$1,'rzp_test_demo')", [IDS.admin]), '42501', 'legacy unfenced service reservation is closed');
for (const action of ['create','verify','status']) {
  check((await rpc('select public.authorize_payment_actor($1,$2,$3) r', [ACCOUNTANT, action, 'aal2'])).r === false, `accountant cannot invoke mutating payment ${action}`);
}
check((await rpc("select public.authorize_payment_actor($1,'status','aal1') r", [IDS.parent])).r === true, 'parent payment status checks remain available at AAL1');
await rejectsWith(asUser(IDS.parent, "select public.authorize_payment_actor($1,'create','aal2')", [IDS.admin]), '42501', 'clients cannot forge privileged actor assurance');
await db.query("update public.razorpay_orders set created_at=now()-interval '1 hour' where status in ('creating','created')");
const report = (await asUser(ACCOUNTANT, 'select public.payment_reconciliation_report(200) r', [], { aal: 'aal1' }))[0].r;
check(report.length > 0 && report.every(row => row.reference !== alphaOrder.id), 'accountant sees same-school reconciliation exceptions at AAL1');
await rejectsWith(asUser(IDS.parent, 'select public.payment_reconciliation_report()'), '42501', 'parent cannot read staff reconciliation exceptions');
await rejectsWith(asUser(ACCOUNTANT, 'select public.payment_reconciliation_report(201)'), '22023', 'reconciliation report has a server-enforced row limit');

finish('payment authorization');
