import {existsSync} from 'node:fs';
// Hosted synthetic fleet workflow. Creates only explicitly scoped synthetic registry rows.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createClient} from '@supabase/supabase-js';
import pg from 'pg';
import {totp} from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env=parseEnv(await readFile('.env.local','utf8'));
const f=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
assert(f.school.startsWith('showcase_verify_'));
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const clients=[];const evidence={observed_at:new Date().toISOString(),checks:[]};let stage='connect';
function ok(r){if(r.error)throw Object.assign(new Error('RPC refused'),{code:r.error.code});return r.data;}
function pass(){evidence.checks.push(stage);console.log('PASS '+stage);}
async function login(name,mfa=false){const u=f.users[name];const c=createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});clients.push(c);ok(await c.auth.signInWithPassword({email:u.email,password:u.password}));if(mfa)ok(await c.auth.mfa.challengeAndVerify({factorId:u.factorId,code:totp(u.totpSecret)}));return c;}
try{
await db.connect();const admin=await login('principal',true);const reviewer=await login('admin',true);const parent=await login('parent');const other=await login('otherPrincipal',true);
stage='admissions workflow creates synthetic fee record';
const statePath='.local/scholarship-acceptance-state.json';
let state=existsSync(statePath)?JSON.parse(await readFile(statePath,'utf8')):{};
let application;
if(state.admission){application=ok(await admin.from('admission_applications').select('*').eq('id',state.admission).single());}
else{const suffix=Date.now();application=ok(await admin.rpc('create_admission_application',{p_payload:{applicant:{name:'Synthetic Scholarship Applicant '+suffix,dob:'2015-04-12',gender:'Male',address:'Synthetic showcase address'},guardians:[{relation:'Father',name:'Synthetic Scholarship Guardian',phone:'000'+String(suffix).slice(-7),email:'synthetic-'+suffix+'@showcase.example.invalid'}],requested_class_id:'class_'+f.suffix,remarks:'Synthetic scholarship acceptance only'}}));state.admission=application.id;await writeFile(statePath,JSON.stringify(state),{mode:0o600});}
if(application.status==='DRAFT')application=ok(await admin.rpc('submit_admission_application',{p_id:application.id,p_expected_version:application.version}));
if(application.status==='SUBMITTED')application=ok(await reviewer.rpc('review_admission_application',{p_id:application.id,p_status:'UNDER_REVIEW',p_remark:'Synthetic review',p_section_id:null,p_expected_version:application.version}));
if(application.status==='UNDER_REVIEW')application=ok(await reviewer.rpc('review_admission_application',{p_id:application.id,p_status:'APPROVED',p_remark:'Synthetic approval',p_section_id:'section_'+f.suffix,p_expected_version:application.version}));
if(application.status==='APPROVED')application=ok(await admin.rpc('finalize_admission',{p_id:application.id,p_fee_amount:100000,p_parent_ids:[],p_expected_version:application.version}));
assert.equal(application.status,'ENROLLED');const feeId=(await db.query('select id from public.fee_records where student_id=$1 and school_id=$2',[application.student_id,f.school])).rows[0].id;
pass();
stage='configure proposed synthetic school procedure';ok(await admin.rpc('configure_scholarship_procedure',{p_enabled:true,p_reason:'Owner-approved proposed synthetic procedure'}));pass();
stage='application replay and independent approval enforcement';const id=crypto.randomUUID();const request={p_request:id,p_fee:feeId,p_name:'Synthetic Manual Merit',p_amount:10000,p_reason:'Synthetic office application'};ok(await admin.rpc('request_scholarship',request));ok(await admin.rpc('request_scholarship',request));assert.equal((await admin.rpc('review_scholarship',{p_request:id,p_approve:true,p_reason:'Forbidden self approval'})).error?.code,'42501');ok(await reviewer.rpc('review_scholarship',{p_request:id,p_approve:true,p_reason:'Synthetic independent approval'}));pass();
stage='approved award changes billing once and preserves payment fields';ok(await reviewer.rpc('award_scholarship',{p_request:id,p_reason:'Synthetic approved award'}));ok(await reviewer.rpc('award_scholarship',{p_request:id,p_reason:'Synthetic award retry'}));const saved=(await db.query('select payload from public.fee_records where id=$1',[feeId])).rows[0].payload;assert.equal(saved.totalFee,90000);assert.equal(saved.discountScholarship,10000);assert.equal(saved.paidAmount,0);assert.deepEqual(saved.transactions,[]);assert.equal((await db.query('select status from public.scholarship_applications where id=$1',[id])).rows[0].status,'AWARDED');pass();
stage='direct concession bypass is denied';assert.equal((await admin.from('fee_records').update({payload:{...saved,scholarshipName:'Forbidden bypass'}}).eq('id',feeId)).error?.code,'42501');pass();
stage='Parent and foreign-school application access denied';assert.equal(ok(await parent.from('scholarship_applications').select('id')).length,0);assert.equal((await other.rpc('review_scholarship',{p_request:id,p_approve:false,p_reason:'Foreign school forbidden'})).error?.code,'42501');pass();
evidence.synthetic_ids={fee_id:feeId,application_id:id};evidence.success=true;
}catch(error){evidence.success=false;evidence.failure={stage,code:error?.code??'ASSERTION_OR_CONNECTION'};process.exitCode=1;}finally{await db.end().catch(()=>{});for(const c of clients)c.auth.stopAutoRefresh();const file='test-results/showcase-scholarship-acceptance-'+Date.now()+'.json';await writeFile(file,JSON.stringify(evidence,null,2));console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
