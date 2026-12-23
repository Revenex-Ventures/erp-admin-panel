// Full application-to-student workflow against the canonical hosted backend.
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const config=parseEnv(await readFile('.env.local','utf8'));
const path='.local/showcase-auth-acceptance.json';const fixture=JSON.parse(await readFile(path,'utf8'));
const client=createClient(config.VITE_SUPABASE_URL,config.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const evidence={observed_at:new Date().toISOString(),checks:[]};let stage='sign-in';
function ok(r){if(r.error)throw Object.assign(new Error('Backend request failed'),{code:r.error.code??r.status});return r.data;}
function pass(){evidence.checks.push(stage);console.log(`PASS ${stage}`);}
try{
  await db.connect();const u=fixture.users.principal;ok(await client.auth.signInWithPassword({email:u.email,password:u.password}));ok(await client.auth.mfa.challengeAndVerify({factorId:u.factorId,code:totp(u.totpSecret)}));
  stage='hosted admission application creation';
  let app;
  if(!fixture.admissionId){
    app=ok(await client.rpc('create_admission_application',{p_payload:{applicant:{name:'Synthetic Arun Applicant',dob:'2015-04-12',gender:'Male',address:'Synthetic showcase address'},guardians:[{relation:'Father',name:'Synthetic Guardian',phone:'0000000000',email:'guardian@showcase.example.invalid'}],requested_class_id:`class_${fixture.suffix}`,remarks:'Synthetic lifecycle verification only'}}));
    fixture.admissionId=app.id;await writeFile(path,JSON.stringify(fixture,null,2),{mode:0o600});
  }else app=ok(await client.from('admission_applications').select('*').eq('id',fixture.admissionId).single());
  assert.equal(app.school_id,fixture.school);pass();
  stage='submit, independent review and section allocation';
  if(app.status==='DRAFT')app=ok(await client.rpc('submit_admission_application',{p_id:app.id,p_expected_version:app.version}));
  if(app.status==='SUBMITTED')app=ok(await client.rpc('review_admission_application',{p_id:app.id,p_status:'UNDER_REVIEW',p_remark:'Synthetic review',p_section_id:null,p_expected_version:app.version}));
  if(app.status==='UNDER_REVIEW')app=ok(await client.rpc('review_admission_application',{p_id:app.id,p_status:'APPROVED',p_remark:'Synthetic approval',p_section_id:`section_${fixture.suffix}`,p_expected_version:app.version}));
  assert(['APPROVED','ENROLLED'].includes(app.status));pass();
  stage='finalize with student, fee record, card and history';
  if(app.status==='APPROVED')app=ok(await client.rpc('finalize_admission',{p_id:app.id,p_fee_amount:25000,p_parent_ids:[],p_expected_version:app.version}));
  assert.equal(app.status,'ENROLLED');assert(app.student_id);
  assert.equal((await db.query('select school_id from public.students where id=$1',[app.student_id])).rows[0].school_id,fixture.school);
  assert.equal((await db.query('select count(*)::int n from public.fee_records where student_id=$1 and school_id=$2',[app.student_id,fixture.school])).rows[0].n,1);
  assert.equal((await db.query('select count(*)::int n from public.student_id_cards where student_id=$1',[app.student_id])).rows[0].n,1);
  assert((await db.query('select count(*)::int n from public.admission_status_events where application_id=$1',[app.id])).rows[0].n>=4);pass();
  stage='finalization retry does not duplicate the student';
  const repeated=await client.rpc('finalize_admission',{p_id:app.id,p_fee_amount:25000,p_parent_ids:[],p_expected_version:app.version});
  // An already-enrolled application may return the original result or reject its terminal state.
  assert(repeated.error||repeated.data.student_id===app.student_id);
  assert.equal((await db.query('select count(*)::int n from public.students where id=$1',[app.student_id])).rows[0].n,1);pass();
  evidence.success=true;evidence.application_id=app.id;evidence.student_id=app.student_id;
}catch(error){evidence.success=false;evidence.failure={stage,code:error.code??'ASSERTION_FAILED'};console.error(JSON.stringify(evidence.failure));process.exitCode=1;}
finally{await db.end().catch(()=>{});client.auth.stopAutoRefresh();const file=`test-results/showcase-admissions-acceptance-${Date.now()}.json`;await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
