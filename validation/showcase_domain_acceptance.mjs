// Real authenticated HTTP workflow checks on explicitly created synthetic tenants only.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';

process.loadEnvFile('.env.showcase.local');
const config=parseEnv(await readFile('.env.local','utf8'));
assert.equal(new URL(config.VITE_SUPABASE_URL).hostname,'nhaxnuaxyqkgnlkwpqkw.supabase.co');
const path='.local/showcase-auth-acceptance.json';
const fixture=JSON.parse(await readFile(path,'utf8'));
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const clients={};const evidence={observed_at:new Date().toISOString(),authentication:'Actual GoTrue JWT and PostgREST',checks:[]};
let stage='connect';
function ok(result){if(result.error)throw Object.assign(new Error('Backend rejected request'),{code:result.error.code??String(result.status)});return result.data;}
function pass(){evidence.checks.push(stage);console.log(`PASS ${stage}`);}
async function login(name,mfa=false){
  const user=fixture.users[name];const c=createClient(config.VITE_SUPABASE_URL,config.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});clients[name]=c;
  ok(await c.auth.signInWithPassword({email:user.email,password:user.password}));
  if(mfa)ok(await c.auth.mfa.challengeAndVerify({factorId:user.factorId,code:totp(user.totpSecret)}));return c;
}
const remember=()=>writeFile(path,JSON.stringify(fixture,null,2),{mode:0o600});
try{
  await db.connect();await db.query("set statement_timeout='30s'; set lock_timeout='3s'");
  const leader=await login('principal',true),teacher=await login('teacher'),parent=await login('parent'),finance=await login('accountant',true),other=await login('otherPrincipal',true);
  stage='synthetic teacher subject assignment';
  await db.query(`insert into public.teachers(id,school_id,session_id,profile_id,payload) values($1,$2,$3,$4,$5::jsonb) on conflict(id) do nothing`,
    [`teacher_${fixture.suffix}`,fixture.school,fixture.session,fixture.users.teacher.id,JSON.stringify({name:'Synthetic Teacher',employeeId:`SV-${fixture.suffix}`,subjects:['Mathematics'],assignedClasses:['10-A'],schoolId:fixture.school,sessionId:fixture.session})]);pass();
  stage='teacher attendance save and independent read-back';
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const roster=(await db.query('select s.id,coalesce(a.version,0) as version from public.students s left join public.attendance a on a.student_id=s.id and a.record_date=$3 and a.session_slot=$4 where s.school_id=$1 and s.section_id=$2',[fixture.school,`section_${fixture.suffix}`,date,'Morning Roll Call'])).rows;
  const attendance=ok(await teacher.rpc('save_roll_call',{p_section:`section_${fixture.suffix}`,p_date:date,p_slot:'Morning Roll Call',p_entries:roster.map(student=>({student_id:student.id,status:'PRESENT',remark:'Synthetic verification',expected_version:student.version}))}));
  assert(attendance);assert.equal((await db.query('select status from public.attendance where student_id=$1 and record_date=$2 and session_slot=$3',[fixture.studentId,date,'Morning Roll Call'])).rows[0].status,'PRESENT');pass();
  stage='parent attendance reads and foreign-school denial';
  assert.equal(ok(await parent.from('attendance').select('id').eq('student_id',fixture.studentId).eq('session_slot','Morning Roll Call')).length,1);
  assert.equal(ok(await other.from('attendance').select('id').eq('student_id',fixture.studentId)).length,0);pass();
  stage='teacher mark draft and parent unpublished-result boundary';
  const marks=ok(await teacher.from('marks').select('version').eq('student_id',fixture.studentId).eq('term','Synthetic Verification').eq('subject','Mathematics'));
  ok(await teacher.rpc('save_draft_mark',{p_student:fixture.studentId,p_term:'Synthetic Verification',p_subject:'Mathematics',p_obtained:80,p_maximum:100,p_expected_version:marks[0]?.version??0}));
  assert.equal(ok(await parent.from('marks').select('id').eq('student_id',fixture.studentId).eq('term','Synthetic Verification')).length,0);pass();
  stage='expense create/update and revision through validated RPC';
  const expense={date,category:'SUPPLIES',paidTo:'Synthetic Verification Supplier',amountPaise:10000,note:'Synthetic expense only'};
  if(!fixture.expenseId){const row=ok(await leader.rpc('save_expense',{p_id:null,p_payload:expense,p_reason:'Synthetic CREATE'}));fixture.expenseId=row.id;await remember();}
  ok(await leader.rpc('save_expense',{p_id:fixture.expenseId,p_payload:{...expense,note:'Synthetic verified UPDATE'},p_reason:'Controlled synthetic update'}));
  assert.equal((await db.query('select payload from public.expenses where id=$1',[fixture.expenseId])).rows[0].payload.note,'Synthetic verified UPDATE');pass();
  stage='PTA member and meeting actual table contracts';
  for(const [table,id,payload] of [['pta_members',`member_${fixture.suffix}`,{name:'Synthetic PTA Member',role:'Member',phone:'',email:'',occupation:'Synthetic'}],['pta_meetings',`meeting_${fixture.suffix}`,{title:'Synthetic Verification Meeting',date,agenda:'Synthetic data only',minutes:'Verification'}]]){
    ok(await leader.from(table).upsert({id,school_id:fixture.school,session_id:fixture.session,payload}));
    assert.equal((await db.query(`select count(*)::int n from public.${table} where id=$1 and school_id=$2`,[id,fixture.school])).rows[0].n,1);
  }pass();
  stage='transport allocation and parent route read';
  if(!fixture.routeId){const route=ok(await leader.rpc('save_catalog_record',{p_table:'transport_routes',p_id:null,p_payload:{routeNumber:`SV-${fixture.suffix}`,routeName:'Synthetic Verification Route',totalCapacity:2,assignedStudents:0,stops:['Synthetic Stop']},p_reason:'Synthetic transport CREATE'}));fixture.routeId=route.id;await remember();}
  const previous=ok(await leader.from('transport_allocations').select('route_id').eq('student_id',fixture.studentId))[0]?.route_id??null;
  ok(await leader.rpc('assign_student_transport',{p_student:fixture.studentId,p_route:fixture.routeId,p_expected_route:previous,p_reason:'Controlled synthetic allocation'}));
  assert.equal(ok(await parent.rpc('child_transport',{p_student:fixture.studentId})).routeNumber,`SV-${fixture.suffix}`);
  assert.equal(ok(await other.from('transport_allocations').select('student_id').eq('student_id',fixture.studentId)).length,0);pass();
  stage='counter receipt idempotency without external payment';
  fixture.counterRequestId??=randomUUID();await remember();
  const args={p_fee_id:`enrollment_${fixture.studentId}`,p_amount:1000,p_method:'CASH',p_cheque:null,p_note:'Synthetic office cash verification',p_client_id:fixture.counterRequestId};
  const first=ok(await leader.rpc('record_offline_payment',args));const retry=ok(await leader.rpc('record_offline_payment',args));
  assert.equal(first.id,retry.id);assert.equal((await db.query('select count(*)::int n from public.offline_fee_receipts where client_request_id=$1',[fixture.counterRequestId])).rows[0].n,1);pass();
  stage='Accountant collection denied and scoped finance reads';
  const denied=await finance.rpc('record_offline_payment',{...args,p_client_id:randomUUID()});assert.equal(denied.error?.code,'42501');ok(await finance.rpc('fee_totals'));ok(await finance.rpc('receipt_totals'));pass();
  stage='stale token deactivated synthetic teacher loses school access';
  await db.query('update public.profiles set deactivated_at=now() where id=$1 and school_id=$2',[fixture.users.teacher.id,fixture.school]);
  try{assert.equal(ok(await teacher.from('students').select('id')).length,0);}
  finally{await db.query('update public.profiles set deactivated_at=null where id=$1 and school_id=$2',[fixture.users.teacher.id,fixture.school]);}pass();
  evidence.success=true;
}catch(error){evidence.success=false;evidence.failure={stage,code:error.code??'ASSERTION_FAILED'};console.error(JSON.stringify(evidence.failure));process.exitCode=1;}
finally{await db.end().catch(()=>{});for(const c of Object.values(clients))c.auth.stopAutoRefresh();const file=`test-results/showcase-domain-acceptance-${Date.now()}.json`;await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
