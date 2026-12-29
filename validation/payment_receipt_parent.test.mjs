import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startPg, IDS, SCHOOL, SESSION } from './lib/pgharness.mjs';

const db = await startPg();
const { q, asUser } = db;
const outsider = '00000000-0000-0000-0000-000000000009';
const orderId = randomUUID();
const receiptId = randomUUID();
try {
  await q("insert into auth.users(id,email) values($1,'unlinked-parent@revenex.test')", [outsider]);
  await q("insert into public.profiles(id,school_id,session_id,role,name,email) values($1,$2,$3,'PARENT','Unlinked Parent','unlinked-parent@revenex.test')", [outsider, SCHOOL, SESSION]);
  await q("insert into public.razorpay_orders(id,school_id,session_id,fee_id,payer_id,amount,key_id,status,provider_order_id) values($1,$2,$3,'demo_fee',$4,500000,'rzp_test_synthetic','paid','order_SyntheticParentRead')", [orderId, SCHOOL, SESSION, IDS.student]);
  await q("insert into public.fee_payment_receipts(id,school_id,session_id,order_id,payment_id,receipt_no,amount) values($1,$2,$3,$4,'pay_SyntheticParentRead','RZP-TEST-PARENT-READ',500000)", [receiptId, SCHOOL, SESSION, orderId]);
  const visible = async actor => ({
    orders: await asUser(actor, 'select id from public.razorpay_orders where id=$1', [orderId]),
    receipts: await asUser(actor, 'select id from public.fee_payment_receipts where id=$1', [receiptId]),
  });
  for (const actor of [IDS.parent, IDS.student, IDS.admin]) {
    const result = await visible(actor);
    assert.equal(result.orders.length, 1);
    assert.equal(result.receipts.length, 1);
  }
  const denied = await visible(outsider);
  assert.equal(denied.orders.length, 0);
  assert.equal(denied.receipts.length, 0);
  await assert.rejects(() => asUser(IDS.parent, "insert into public.razorpay_orders(school_id,session_id,fee_id,payer_id,amount,key_id) values($1,$2,'demo_fee',$3,500000,'rzp_test_synthetic')", [SCHOOL, SESSION, IDS.parent]));
  await q('update public.profiles set deactivated_at=now() where id=$1', [IDS.parent]);
  const disabled = await visible(IDS.parent);
  assert.equal(disabled.orders.length, 0);
  assert.equal(disabled.receipts.length, 0);
  console.log('PASS linked Parent, Student and Admin can read; unlinked and disabled Parent cannot; Parent cannot write');
} finally { await db.stop(); }
