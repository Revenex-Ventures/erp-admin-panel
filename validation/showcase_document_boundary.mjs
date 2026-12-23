// Actual hosted assignment RPC verifies newly activated document guards.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const config=parseEnv(await readFile('.env.local','utf8'));
const fixture=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
const client=createClient(config.VITE_SUPABASE_URL,config.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const evidence={observed_at:new Date().toISOString(),checks:[]};let stage='sign-in';
function ok(r){if(r.error)throw Object.assign(new Error('Hosted request failed'),{code:r.error.code??r.status});return r.data;}
try{
  await db.connect();const principal=fixture.users.principal;
  ok(await client.auth.signInWithPassword({email:principal.email,password:principal.password}));
  ok(await client.auth.mfa.challengeAndVerify({factorId:principal.factorId,code:totp(principal.totpSecret)}));
  const trusted=(await db.query('select object_path from public.file_metadata where id=$1 and school_id=$2 and inspected_at is not null',[fixture.documentId,fixture.school])).rows[0];assert(trusted);
  stage='inspected attachment accepted by actual assignment RPC';
  const id=`showcase_doc_assignment_${fixture.suffix}`;
  const prior=ok(await client.from('assignments').select('version').eq('id',id))[0];
  const args={p_id:id,p_section:`section_${fixture.suffix}`,p_payload:{title:'Synthetic inspected document verification',subject:'Mathematics',instructions:'Synthetic attachment only',attachmentUrl:`supabase://erp-documents/${trusted.object_path}`},p_due_date:'2026-12-31',p_publish:false,p_expected_version:prior?.version??0};
  ok(await client.rpc('write_assignment',args));
  assert.equal((await db.query('select payload from public.assignments where id=$1',[id])).rows[0].payload.attachmentUrl,args.p_payload.attachmentUrl);
  evidence.checks.push(stage);console.log(`PASS ${stage}`);
  stage='uninspected stored attachment rejected by actual assignment RPC';
  const untrusted=(await db.query('select f.object_path from public.file_metadata f join storage.objects o on o.bucket_id=$1 and o.name=f.object_path where f.school_id=$2 and f.inspected_at is null limit 1',['erp-documents',fixture.school])).rows[0];assert(untrusted);
  const result=await client.rpc('write_assignment',{...args,p_id:`showcase_rejected_doc_${fixture.suffix}`,p_expected_version:0,p_payload:{...args.p_payload,attachmentUrl:`supabase://erp-documents/${untrusted.object_path}`}});
  assert.equal(result.error?.code,'23514');
  assert.equal((await db.query('select count(*)::int n from public.assignments where id=$1',[`showcase_rejected_doc_${fixture.suffix}`])).rows[0].n,0);
  evidence.checks.push(stage);console.log(`PASS ${stage}`);evidence.success=true;
}catch(error){evidence.success=false;evidence.failure={stage,code:error.code??'ASSERTION_FAILED'};console.error(JSON.stringify(evidence.failure));process.exitCode=1;}
finally{await db.end().catch(()=>{});client.auth.stopAutoRefresh();const file=`test-results/showcase-document-boundary-${Date.now()}.json`;await writeFile(file,JSON.stringify(evidence,null,2),{flag:'wx'});console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
