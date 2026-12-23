// Hosted SQL payment simulation with synthetic identities. Entire transaction is rolled back.
// No Razorpay endpoint, email or push provider is called.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
process.loadEnvFile('.env.showcase.local');
const fixture=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const evidence={observed_at:new Date().toISOString(),verification:'Hosted PostgreSQL roles and transaction-local claims; simulated provider confirmation; rollback only',checks:[]};
let stage='connect';
const pass=()=>{evidence.checks.push(stage);console.log(`PASS ${stage}`);};
async function actor(name,aal='aal2'){
  await db.query('set local role authenticated');
  const id=fixture.users[name].id;
  await db.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('request.jwt.claim.aal',$3,true)",
    [JSON.stringify({sub:id,role:'authenticated',aal,amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)}]}),id,aal]);
}
async function service(){await db.query('set local role service_role');}
async function rejected(sql,values,expected){await db.query('savepoint expected_denial');let code;try{await db.query(sql,values);}catch(e){code=e.code;}await db.query('rollback to savepoint expected_denial');assert.equal(code,expected);}
try{
  await db.connect();await db.query("set statement_timeout='30s';set lock_timeout='3s'");
  const feeId=`enrollment_${fixture.studentId}`;
  const before=(await db.query('select payload from public.fee_records where id=$1',[feeId])).rows[0].payload;
  await db.query('begin');
  await db.query('insert into public.school_payment_settings(school_id,online_test_payments,note) values($1,true,$2) on conflict(school_id) do nothing',[fixture.school,'Synthetic rollback-only SQL verification']);
  stage='Accountant cannot reserve a TEST order';await service();
  await rejected('select public.reserve_razorpay_order_authorized($1,$2,$3,$4)',[feeId,fixture.users.accountant.id,'rzp_test_ShowcaseDatabaseOnly','aal1'],'42501');pass();
  stage='parent TEST reservation and simulated capture idempotency';
  const order=(await db.query('select public.reserve_razorpay_order_authorized($1,$2,$3,$4) r',[feeId,fixture.users.parent.id,'rzp_test_ShowcaseDatabaseOnly','aal1'])).rows[0].r;
  await db.query('select public.bind_razorpay_order($1,$2)',[order.id,`order_Showcase${fixture.suffix}`]);
  const capture=[order.id,`pay_Showcase${fixture.suffix}`,order.amount,'INR','captured',true];
  const receipt=(await db.query('select public.settle_razorpay_payment($1,$2,$3,$4,$5,$6) r',capture)).rows[0].r;
  const replay=(await db.query('select public.settle_razorpay_payment($1,$2,$3,$4,$5,$6) r',capture)).rows[0].r;
  assert.equal(receipt.id,replay.id);
  await db.query('reset role');
  assert.equal((await db.query('select count(*)::int n from public.payment_events where payment_id=$1 and event_type=$2',[capture[1],'CAPTURED'])).rows[0].n,1);pass();
  const requestId=randomUUID();const requestSql='select public.request_fee_refund($1,$2,$3,$4) r';
  const requestArgs=[receipt.id,500,'Synthetic rollback-only refund',requestId];
  stage='refund AAL1 and non-administrator denials';
  await actor('admin','aal1');await rejected(requestSql,requestArgs,'42501');
  await actor('parent','aal1');await rejected(requestSql,requestArgs,'42501');
  await actor('accountant','aal1');await rejected(requestSql,requestArgs,'42501');pass();
  stage='refund request idempotency and independent approval';
  await actor('admin');const requested=(await db.query(requestSql,requestArgs)).rows[0].r;
  assert.equal((await db.query(requestSql,requestArgs)).rows[0].r.id,requested.id);
  await rejected('select public.review_fee_refund($1,true)',[requested.id],'42501');
  await actor('principal');await db.query('select public.review_fee_refund($1,true)',[requested.id]);pass();
  stage='refund provider-pending and processed replay integrity';
  await service();
  await db.query('select public.claim_fee_refund($1,$2,$3)',[requested.id,fixture.users.admin.id,'aal2']);
  const record='select public.record_fee_refund($1,$2,$3,$4,$5,$6)';
  const args=[requested.id,`rfnd_Showcase${fixture.suffix}`,capture[1],500,'INR'];
  await db.query(record,[...args,'pending']);
  await db.query('reset role');
  const captured=Number((await db.query("select payload->>'paidAmount' n from public.fee_records where id=$1",[feeId])).rows[0].n);
  await service();await db.query(record,[...args,'processed']);await db.query(record,[...args,'processed']);await db.query('reset role');
  assert.equal(Number((await db.query("select payload->>'paidAmount' n from public.fee_records where id=$1",[feeId])).rows[0].n),captured-500);
  assert.equal((await db.query("select count(*)::int n from public.audit_logs where action='REFUND_PROCESSED' and record_id=$1",[requested.id])).rows[0].n,1);pass();
  await db.query('rollback');
  stage='simulation rollback preserves committed ledger';
  assert.deepEqual((await db.query('select payload from public.fee_records where id=$1',[feeId])).rows[0].payload,before);pass();
  evidence.success=true;
}catch(error){await db.query('rollback').catch(()=>{});evidence.success=false;evidence.failure={stage,code:error.code??'ASSERTION_FAILED'};console.error(JSON.stringify(evidence.failure));process.exitCode=1;}
finally{await db.end().catch(()=>{});const path=`test-results/showcase-finance-acceptance-${Date.now()}.json`;await writeFile(path,JSON.stringify(evidence,null,2),{flag:'wx'});console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:path}));}
