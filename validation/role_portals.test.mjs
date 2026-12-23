import { bootstrap, IDS, SCHOOL, SESSION, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
try {
  const accountant = '00000000-0000-0000-0000-000000000091';
  await db.query("insert into auth.users(id,email) values ($1,'finance@synthetic.test')", [accountant]);
  await db.query("insert into public.profiles(id,school_id,session_id,role,name,email) values($1,$2,$3,'ACCOUNTANT','Synthetic Accountant','finance@synthetic.test')", [accountant, SCHOOL, SESSION]);
  const report = (await asUser(accountant, 'select public.fee_totals() as r', [], { aal: 'aal1' }))[0].r;
  const scope = await db.query("select count(*)::integer n from public.fee_records where school_id=$1 and session_id=$2", [SCHOOL, SESSION]);
  check(report.records > 0 && report.records === scope.rows[0].n, 'accountant totals are derived from the current scoped fee ledger');
  check((await asUser(accountant, 'select public.receipt_totals() as r', [], { aal: 'aal1' }))[0].r.count >= 0, 'accountant may read receipt totals');
  for (const table of ['fee_payment_receipts', 'razorpay_orders', 'fee_records']) {
    const count = (await asUser(accountant, `select count(*)::integer n from public.${table} where school_id=$1 and session_id=$2`, [SCHOOL, SESSION], { aal: 'aal1' }))[0].n;
    const scoped = (await db.query(`select count(*)::integer n from public.${table} where school_id=$1 and session_id=$2`, [SCHOOL, SESSION])).rows[0].n;
    check(count === scoped, `accountant reads the current school scope for ${table}`);
  }
  check((await asUser(accountant, 'select count(*)::integer n from public.fee_refunds', [], { aal: 'aal1' }))[0].n >= 0, 'accountant may read refund history for scoped receipts');
  await rejectsWith(asUser(accountant, "insert into public.fee_refunds(id) values ('00000000-0000-4000-8000-000000000001')", [], { aal: 'aal1' }), '42501', 'accountant cannot write refund history');
  const feeId = (await db.query('select id from public.fee_records where school_id=$1 and session_id=$2 limit 1', [SCHOOL, SESSION])).rows[0].id;
  await db.query(`insert into public.offline_fee_receipts(school_id,session_id,fee_id,receipt_no,amount,method,status,received_by)
    values ($1,$2,$3,'RLS-CHECK-1',1000,'CASH','CLEARED',$4)`, [SCHOOL, SESSION, feeId, IDS.admin]);
  check((await asUser(IDS.admin, 'select count(*)::integer n from public.offline_fee_receipts where receipt_no=$1', ['RLS-CHECK-1'], { aal: 'aal1' }))[0].n === 1, 'staff read the counter receipt');
  check((await asUser(accountant, 'select count(*)::integer n from public.offline_fee_receipts where receipt_no=$1', ['RLS-CHECK-1'], { aal: 'aal1' }))[0].n === 0, 'accountant cannot see counter receipts until that role decision is made');
  await rejectsWith(asUser(accountant, "insert into public.offline_fee_receipts(id) values ('00000000-0000-4000-8000-000000000002')", [], { aal: 'aal1' }), '42501', 'accountant cannot record counter receipts');
  await rejectsWith(asUser(IDS.parent, 'select public.fee_totals()'), '42501', 'parent cannot request school-wide finance totals');
  await rejectsWith(asUser(IDS.teacher, 'select public.receipt_totals()'), '42501', 'teacher cannot request receipt totals');
  const relations = (await db.query("select tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'")).rows;
  for (const name of ['parent_student_links', 'fee_payment_receipts', 'study_materials', 'attendance', 'fee_records', 'notifications']) {
    check(relations.some(row => row.tablename === name), `${name} is included in the Realtime publication`);
  }
} finally {
  await db.close();
}
finish('role portal and realtime contracts');
