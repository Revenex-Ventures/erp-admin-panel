// Actual hosted private Storage and Realtime checks using controlled fixtures only.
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
const fixture=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const clients=[];const evidence={observed_at:new Date().toISOString(),checks:[]};
let stage='connect';
function ok(r){if(r.error)throw Object.assign(new Error('Hosted request failed'),{code:r.error.code??r.status});return r.data;}
function pass(){evidence.checks.push(stage);console.log(`PASS ${stage}`);}
async function login(name){const u=fixture.users[name];const c=createClient(config.VITE_SUPABASE_URL,config.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});clients.push(c);ok(await c.auth.signInWithPassword({email:u.email,password:u.password}));ok(await c.auth.mfa.challengeAndVerify({factorId:u.factorId,code:totp(u.totpSecret)}));return c;}
try{
  await db.connect();const principal=await login('principal'),other=await login('otherPrincipal');
  stage='private Storage metadata and object upload';
  fixture.documentId??=randomUUID();
  await writeFile('.local/showcase-auth-acceptance.json',JSON.stringify(fixture,null,2),{mode:0o600});
  const id=fixture.documentId;const path=`${fixture.school}/${fixture.session}/${fixture.users.principal.id}/${id}`;
  const bytes=new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
  if(!(await db.query('select id from public.file_metadata where id=$1',[id])).rowCount)
    ok(await principal.from('file_metadata').insert({id,school_id:fixture.school,session_id:fixture.session,owner_id:fixture.users.principal.id,object_path:path,name:'synthetic-showcase-verification.pdf',mime_type:'application/pdf',size_bytes:bytes.length}));
  if(!(await db.query('select id from storage.objects where bucket_id=$1 and name=$2',['erp-documents',path])).rowCount)
    ok(await principal.storage.from('erp-documents').upload(path,bytes,{contentType:'application/pdf',upsert:false}));
  evidence.synthetic_file_id=id;pass();
  stage='private Storage download and database read-back';
  const blob=ok(await principal.storage.from('erp-documents').download(path));assert.equal((await blob.arrayBuffer()).byteLength,bytes.length);
  assert.equal(Number((await db.query('select size_bytes from public.file_metadata where id=$1 and school_id=$2',[id,fixture.school])).rows[0].size_bytes),bytes.length);pass();
  stage='other school private object denial';
  assert((await other.storage.from('erp-documents').download(path)).error);pass();
  stage='hosted inspector compatibility probe';
  const inspected=await principal.functions.invoke('inspect-document',{body:{file_id:id}});
  const inspection=(await db.query('select inspected_at,content_sha256 from public.file_metadata where id=$1',[id])).rows[0];
  evidence.inspector={http_success:!inspected.error,format_only:inspected.data?.inspection==='FORMAT_ONLY',trusted_inspection_recorded:!!inspection.inspected_at&&!!inspection.content_sha256};
  if(evidence.inspector.http_success&&evidence.inspector.trusted_inspection_recorded)pass();
  else evidence.checks.push('Inspector cutover blocked: compatible trusted inspection not verified');

  stage='actual Realtime subscription';
  let received;const message=new Promise(resolve=>{received=resolve;});
  const channel=principal.channel(`showcase-verification-${randomUUID()}`).on('postgres_changes',{event:'UPDATE',schema:'public',table:'library_books',filter:`school_id=eq.${fixture.school}`},payload=>{if(payload.new.id===fixture.bookId)received(payload.new);});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Object.assign(new Error(),{code:'REALTIME_TIMEOUT'})),20000);channel.subscribe((status)=>{if(status==='SUBSCRIBED'){clearTimeout(timer);resolve();}else if(status==='CHANNEL_ERROR'){clearTimeout(timer);reject(Object.assign(new Error(),{code:'REALTIME_CHANNEL_ERROR'}));}});});pass();
  stage='actual Realtime delivery after authenticated write';
  const row=ok(await principal.from('library_books').select('payload').eq('id',fixture.bookId).single());
  ok(await principal.rpc('save_catalog_record',{p_table:'library_books',p_id:fixture.bookId,p_payload:{...row.payload,shelfLocation:'LIVE-VERIFIED'},p_reason:'Controlled actual Realtime verification'}));
  const updated=await Promise.race([message,new Promise((_,reject)=>setTimeout(()=>reject(Object.assign(new Error(),{code:'REALTIME_EVENT_TIMEOUT'})),20000))]);
  assert.equal(updated.payload.shelfLocation,'LIVE-VERIFIED');pass();
  await principal.removeChannel(channel);
  evidence.success=true;
}catch(error){evidence.success=false;evidence.failure={stage,code:error.code??error.name??'FAILED'};console.error(JSON.stringify(evidence.failure));process.exitCode=1;}
finally{await db.end().catch(()=>{});for(const c of clients){await c.removeAllChannels().catch(()=>{});c.auth.stopAutoRefresh();}const path=`test-results/showcase-storage-realtime-${Date.now()}.json`;await writeFile(path,JSON.stringify(evidence,null,2),{flag:'wx'});console.log(JSON.stringify({success:evidence.success,inspector:evidence.inspector,checks:evidence.checks.length,evidence:path}));}
