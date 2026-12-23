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
await db.connect();const admin=await login('principal',true);const parent=await login('parent');const other=await login('otherPrincipal',true);
const route=(await db.query('select route_id from public.transport_allocations where school_id=$1 and session_id=$2 and student_id=$3',[f.school,f.session,f.studentId])).rows[0];assert(route);
const number='SYN-'+Date.now();
stage='create vehicle and independent read-back';const vehicle=ok(await admin.rpc('save_transport_vehicle',{p_id:null,p_payload:{vehicleNumber:number,seatingCapacity:100},p_reason:'Synthetic hosted fleet acceptance'}));assert.equal((await db.query('select payload from public.transport_vehicles where school_id=$1 and session_id=$2 and id=$3',[f.school,f.session,vehicle.id])).rows[0].payload.vehicleNumber,number);pass();
stage='create driver and attendant';const driver=ok(await admin.rpc('save_transport_staff',{p_id:null,p_payload:{name:'Synthetic Fleet Driver',staffRole:'DRIVER',phone:'+91 90000 00000'},p_reason:'Synthetic acceptance'}));const attendant=ok(await admin.rpc('save_transport_staff',{p_id:null,p_payload:{name:'Synthetic Fleet Attendant',staffRole:'ATTENDANT'},p_reason:'Synthetic acceptance'}));pass();
stage='assign crew and Parent read-back';ok(await admin.rpc('set_route_crew',{p_route:route.route_id,p_vehicle:vehicle.id,p_driver:driver.id,p_attendant:attendant.id,p_reason:'Synthetic hosted acceptance'}));assert.equal(ok(await parent.rpc('child_transport',{p_student:f.studentId})).vehicleNumber,number);pass();
stage='edit registry propagates to authoritative route and Parent';const updated=number+'-E';ok(await admin.rpc('save_transport_vehicle',{p_id:vehicle.id,p_payload:{vehicleNumber:updated,seatingCapacity:100},p_reason:'Synthetic registry correction'}));ok(await admin.rpc('save_transport_staff',{p_id:driver.id,p_payload:{name:'Synthetic Updated Driver',staffRole:'DRIVER',phone:'+91 91111 11111'},p_reason:'Synthetic correction'}));assert.equal(ok(await parent.rpc('child_transport',{p_student:f.studentId})).vehicleNumber,updated);const payload=(await db.query('select payload from public.transport_routes where school_id=$1 and session_id=$2 and id=$3',[f.school,f.session,route.route_id])).rows[0].payload;assert.equal(payload.driverName,'Synthetic Updated Driver');pass();
stage='assigned retirement and Parent write denied';assert.equal((await admin.rpc('save_transport_vehicle',{p_id:vehicle.id,p_payload:{vehicleNumber:updated,seatingCapacity:100,status:'RETIRED'},p_reason:'Synthetic forbidden retirement'})).error?.code,'23514');assert.equal((await parent.rpc('save_transport_vehicle',{p_id:null,p_payload:{vehicleNumber:'DENIED',seatingCapacity:10},p_reason:'Synthetic role test'})).error?.code,'42501');pass();
stage='foreign-school registry read and assignment denied';const hidden=await other.from('transport_vehicles').select('id').eq('school_id',f.school);ok(hidden);assert.equal(hidden.data.length,0);assert.equal((await other.rpc('set_route_crew',{p_route:route.route_id,p_vehicle:vehicle.id,p_driver:null,p_attendant:null,p_reason:'Synthetic school denial'})).error?.code,'42501');pass();
evidence.synthetic_ids={vehicle:vehicle.id,driver:driver.id,attendant:attendant.id};evidence.success=true;
}catch(error){evidence.success=false;evidence.failure={stage,code:error?.code??'ASSERTION_OR_CONNECTION'};process.exitCode=1;}finally{await db.end().catch(()=>{});for(const c of clients)c.auth.stopAutoRefresh();const file='test-results/showcase-fleet-acceptance-'+Date.now()+'.json';await writeFile(file,JSON.stringify(evidence,null,2));console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));}
