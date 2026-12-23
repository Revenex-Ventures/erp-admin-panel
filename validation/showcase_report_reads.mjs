// Read-only application-data acceptance; real Auth and existing synthetic tenants only.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createClient} from '@supabase/supabase-js';
import pg from 'pg';
import {totp} from './lib/totp.mjs';
import {reportRows} from '../src/lib/reportRows.ts';
process.loadEnvFile('.env.showcase.local');
const env=parseEnv(await readFile('.env.local','utf8'));
const fixture=JSON.parse(await readFile('.local/showcase-auth-acceptance.json','utf8'));
assert(fixture.school.startsWith('showcase_verify_'));
const db=new pg.Client({connectionString:process.env.SHOWCASE_DB_URL,connectionTimeoutMillis:15000});
const clients=[];const evidence={observed_at:new Date().toISOString(),checks:[],application_data_writes:false};
let stage='connect';
async function login(name){const u=fixture.users[name];const c=createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});clients.push(c);let r=await c.auth.signInWithPassword({email:u.email,password:u.password});assert(!r.error,'Auth refused');r=await c.auth.mfa.challengeAndVerify({factorId:u.factorId,code:totp(u.totpSecret)});assert(!r.error,'MFA refused');return c;}
try{
await db.connect();await db.query('begin read only');
const principal=await login('principal');
for(const table of ['attendance','marks','fee_records','students','sections','classes','exams','assignments']){
stage='complete '+table+' report read';let calls=0;
const rows=await reportRows(async(offset)=>{calls++;const r=await principal.from(table).select('*',{count:'exact'}).eq('school_id',fixture.school).eq('session_id',fixture.session).order('id').range(offset,offset+1);return {data:r.data,count:r.count,error:r.error};});
const expected=(await db.query('select id from public.'+table+' where school_id=$1 and session_id=$2 order by id',[fixture.school,fixture.session])).rows;
assert.deepEqual(rows.map(r=>r.id),expected.map(r=>r.id));assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);evidence.checks.push({stage,rows:rows.length,pages:calls});
}
stage='foreign-school report isolation';const other=await login('otherPrincipal');const blocked=await other.from('fee_records').select('id',{count:'exact'}).eq('school_id',fixture.school).eq('session_id',fixture.session);assert(!blocked.error);assert.equal(blocked.count,0);evidence.checks.push({stage});
await db.query('rollback');evidence.success=true;
}catch(error){evidence.success=false;evidence.failed_stage=stage;evidence.error_code=error?.code??'ASSERTION_OR_CONNECTION';process.exitCode=1;}finally{await db.end().catch(()=>{});for(const c of clients)c.auth.stopAutoRefresh();const file='test-results/showcase-report-reads-'+Date.now()+'.json';await writeFile(file,JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
