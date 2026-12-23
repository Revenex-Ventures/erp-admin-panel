// Controlled hosted fixtures and real GoTrue/PostgREST acceptance. No provider transactions.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';

process.loadEnvFile('.env.showcase.local');
const publicEnv = process.env;
const source = await readFile('.env.local', 'utf8');
const { parseEnv } = await import('node:util');
const config = parseEnv(source);
const url = config.VITE_SUPABASE_URL;
const key = config.VITE_SUPABASE_PUBLISHABLE_KEY;
assert.equal(new URL(url).hostname, 'nhaxnuaxyqkgnlkwpqkw.supabase.co');
const dbUrl = new URL(publicEnv.SHOWCASE_DB_URL);
assert(dbUrl.hostname === 'db.nhaxnuaxyqkgnlkwpqkw.supabase.co' ||
  (dbUrl.hostname.endsWith('.pooler.supabase.com') && decodeURIComponent(dbUrl.username) === 'postgres.nhaxnuaxyqkgnlkwpqkw'));
await mkdir('.local', { recursive: true });
await mkdir('test-results', { recursive: true });
const fixturePath = '.local/showcase-auth-acceptance.json';
let fixture;
if (existsSync(fixturePath)) fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
else {
  const suffix = randomBytes(5).toString('hex');
  fixture = { suffix, school: `showcase_verify_${suffix}`, session: `showcase_year_${suffix}`,
    otherSchool: `showcase_other_${suffix}`, otherSession: `showcase_other_year_${suffix}`,
    users: Object.fromEntries(['principal','admin','approver','teacher','parent','student','accountant','otherPrincipal'].map(name => [name,
      { id: randomUUID(), email: `${name.toLowerCase()}.${suffix}@showcase.example.invalid`, password: randomBytes(24).toString('base64url') + 'aA1!' }])) };
  await writeFile(fixturePath, JSON.stringify(fixture, null, 2), { flag: 'wx', mode: 0o600 });
}
const evidence = { observed_at: new Date().toISOString(), authentication: 'Real GoTrue password, TOTP MFA and PostgREST', checks: [] };
let stage = 'connect';
const clients = {};
const db = new pg.Client({ connectionString: publicEnv.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
function pass(name, detail = {}) { evidence.checks.push({ name, ...detail }); console.log(`PASS ${name}`); }
function accepted(result) {
  if (result.error) throw Object.assign(new Error('Backend request failed'), { code: result.error.code ?? `HTTP_${result.status}`, stage });
  return result.data;
}
async function signIn(name, mfa = false) {
  const user = fixture.users[name];
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  clients[name] = client;
  accepted(await client.auth.signInWithPassword({ email: user.email, password: user.password }));
  if (mfa) {
    if (!user.factorId) {
      const enrollment = accepted(await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Controlled showcase verification' }));
      user.factorId = enrollment.id; user.totpSecret = enrollment.totp.secret;
      await writeFile(fixturePath, JSON.stringify(fixture, null, 2), { mode: 0o600 });
    }
    accepted(await client.auth.mfa.challengeAndVerify({ factorId: user.factorId, code: totp(user.totpSecret) }));
    assert.equal(accepted(await client.auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel, 'aal2');
  }
  return client;
}
try {
  await db.connect();
  await db.query("set statement_timeout='30s'; set lock_timeout='3s'");
  stage = 'controlled fixture provisioning';
  const ids = Object.values(fixture.users).map(u => u.id);
  const found = (await db.query('select id,email,raw_app_meta_data from auth.users where id=any($1::uuid[])', [ids])).rows;
  if (!found.length) {
    await db.query('begin');
    for (const [name, u] of Object.entries(fixture.users)) {
      await db.query(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
        raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change)
        values('00000000-0000-0000-0000-000000000000',$1,'authenticated','authenticated',$2,
          extensions.crypt($3,extensions.gen_salt('bf')),now(),$4::jsonb,$5::jsonb,now(),now(),'','','','')`,
      [u.id, u.email, u.password, JSON.stringify({ provider:'email', providers:['email'], showcase_fixture: fixture.suffix }), JSON.stringify({ name: `Synthetic ${name}` })]);
      await db.query(`insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at)
        values($1,$2,$3::jsonb,'email',now(),now())`, [u.id, u.id, JSON.stringify({ sub:u.id,email:u.email,email_verified:true,phone_verified:false })]);
    }
    await db.query('select public.provision_school($1,$2,$3,$4,$5,$6,$7)', [fixture.school,'Synthetic Showcase Verification School',fixture.session,'Synthetic 2026–2027',fixture.users.principal.id,'Synthetic Principal',fixture.users.principal.email]);
    await db.query('select public.provision_school($1,$2,$3,$4,$5,$6,$7)', [fixture.otherSchool,'Synthetic Isolation Verification School',fixture.otherSession,'Synthetic 2026–2027',fixture.users.otherPrincipal.id,'Synthetic Other Principal',fixture.users.otherPrincipal.email]);
    for (const name of ['admin','approver','teacher','parent','student','accountant']) {
      const u = fixture.users[name];
      await db.query('insert into public.profiles(id,school_id,session_id,role,name,email) values($1,$2,$3,$4,$5,$6)',
        [u.id,fixture.school,fixture.session,name==='approver'?'ADMIN':name.toUpperCase(),`Synthetic ${name}`,u.email]);
    }
    await db.query('insert into public.classes(id,school_id,session_id,grade) values($1,$2,$3,$4)', [`class_${fixture.suffix}`,fixture.school,fixture.session,'10']);
    await db.query('insert into public.sections(id,school_id,session_id,class_id,division) values($1,$2,$3,$4,$5)', [`section_${fixture.suffix}`,fixture.school,fixture.session,`class_${fixture.suffix}`,'A']);
    await db.query('insert into public.section_teachers(id,school_id,session_id,section_id,profile_id) values($1,$2,$3,$4,$5)', [`st_${fixture.suffix}`,fixture.school,fixture.session,`section_${fixture.suffix}`,fixture.users.teacher.id]);
    await db.query('commit');
  } else {
    assert.equal(found.length, ids.length, 'Partial fixture requires reconciliation');
    // Later acceptance creates two additional identities through the deployed
    // account API, which deliberately does not accept arbitrary app_metadata.
    // Verify their exact recorded ID/email and school instead of altering Auth
    // metadata or treating a matching email pattern as ownership evidence.
    const edgeOwned = ['edgeTeacher','recoveryPrincipal'].map(name => fixture.users[name]).filter(Boolean);
    assert(found.every(u => u.raw_app_meta_data?.showcase_fixture === fixture.suffix ||
      edgeOwned.some(owned => owned.id === u.id && owned.email === u.email)));
    for (const owned of edgeOwned) {
      const scope = (await db.query('select school_id from public.profiles where id=$1', [owned.id])).rows[0];
      assert.equal(scope?.school_id, fixture.school);
    }
  }
  pass(stage, { schools: 2, controlled_auth_accounts: ids.length, existing_accounts_modified: false });

  stage = 'real password sign-in';
  const principal = await signIn('principal');
  const profile = accepted(await principal.from('profiles').select('id,school_id,role').eq('id',fixture.users.principal.id).single());
  assert.equal(profile.school_id,fixture.school);
  pass(stage);
  stage = 'AAL1 mutation denied';
  const book = { title:'[SYNTHETIC SHOWCASE] Persistence verification',author:'Synthetic Author',isbn:'',category:'Showcase',totalCopies:2,availableCopies:2,shelfLocation:'DEMO' };
  const denied = await principal.rpc('save_catalog_record',{p_table:'library_books',p_id:null,p_payload:book,p_reason:'Controlled verification'});
  assert(denied.error, 'AAL1 must not write');
  pass(stage);
  stage = 'real Principal TOTP enrollment and challenge';
  const leader = await signIn('principal',true);
  await signIn('admin',true); await signIn('approver',true);
  pass(stage);

  stage = 'enrollment through actual authenticated RPC';
  fixture.studentId ??= `showcase_student_${fixture.suffix}`;
  const existingStudent = accepted(await leader.from('students').select('id').eq('id',fixture.studentId));
  if (!existingStudent.length) accepted(await leader.rpc('enroll_student',{p_id:fixture.studentId,p_section:`section_${fixture.suffix}`,p_payload:{name:'Synthetic Asha Example',admissionNumber:`SHOWCASE-${fixture.suffix}`,rollNumber:1,parentName:'Synthetic Parent',address:'Synthetic verification record'},p_fee_amount:100000}));
  await writeFile(fixturePath, JSON.stringify(fixture,null,2), { mode:0o600 });
  const student = accepted(await leader.from('students').select('id,school_id').eq('id',fixture.studentId).single());
  assert.equal(student.school_id,fixture.school);
  pass(stage);
  stage = 'controlled student and parent login linking';
  await db.query('begin');
  const linkedStudent = await db.query('update public.students set profile_id=$1 where id=$2 and school_id=$3 and (profile_id is null or profile_id=$1) returning id',[fixture.users.student.id,fixture.studentId,fixture.school]);
  assert.equal(linkedStudent.rowCount,1);
  await db.query('insert into public.parent_student_links(id,school_id,session_id,parent_id,student_id) values($1,$2,$3,$4,$5) on conflict do nothing', [`link_${fixture.suffix}`,fixture.school,fixture.session,fixture.users.parent.id,fixture.studentId]);
  await db.query('commit'); pass(stage);

  stage = 'authenticated settings save and scoped audit';
  accepted(await leader.from('school_profile').upsert({school_id:fixture.school,payload:{name:'Synthetic Showcase Verification School',address:'Synthetic data only',phone:'',email:''}}));
  const settings = (await db.query('select payload from public.school_profile where school_id=$1',[fixture.school])).rows[0];
  assert.equal(settings.payload.name,'Synthetic Showcase Verification School'); pass(stage);

  stage = 'authenticated catalog save and independent database read-back';
  if (!fixture.bookId) {
    const record = accepted(await leader.rpc('save_catalog_record',{p_table:'library_books',p_id:null,p_payload:book,p_reason:'Controlled showcase CREATE'}));
    fixture.bookId=record.id;
    await writeFile(fixturePath,JSON.stringify(fixture,null,2),{mode:0o600});
  }
  assert.equal((await db.query('select payload from public.library_books where id=$1 and school_id=$2',[fixture.bookId,fixture.school])).rows[0].payload.title,book.title);
  pass(stage);
  stage = 'authenticated catalog update and revision';
  accepted(await leader.rpc('save_catalog_record',{p_table:'library_books',p_id:fixture.bookId,p_payload:{...book,shelfLocation:'DEMO-VERIFIED'},p_reason:'Controlled showcase UPDATE'}));
  assert.equal((await db.query('select payload from public.library_books where id=$1',[fixture.bookId])).rows[0].payload.shelfLocation,'DEMO-VERIFIED');
  assert((await db.query('select count(*)::int n from public.record_revisions where record_id=$1',[fixture.bookId])).rows[0].n >=2);
  pass(stage);

  stage = 'real role logins and cross-school API isolation';
  const other = await signIn('otherPrincipal',true);
  assert.deepEqual(accepted(await other.from('students').select('id').eq('id',fixture.studentId)),[]);
  assert.deepEqual(accepted(await other.from('library_books').select('id').eq('id',fixture.bookId)),[]);
  for (const name of ['teacher','parent','student','accountant']) {
    const client=await signIn(name,['parent','accountant'].includes(name));
    assert.equal(accepted(await client.from('profiles').select('role').eq('id',fixture.users[name].id).single()).role,name.toUpperCase());
    const result=await client.rpc('save_catalog_record',{p_table:'library_books',p_id:fixture.bookId,p_payload:book,p_reason:'Denied synthetic role write'});
    assert(result.error);
  }
  assert.equal(accepted(await clients.parent.from('students').select('id')).length,1);
  accepted(await clients.accountant.rpc('fee_totals'));
  pass(stage);

  stage = 'real sign-out, re-login and persistent read-back';
  accepted(await leader.auth.signOut({scope:'local'}));
  const relogged=await signIn('principal',true);
  assert.equal(accepted(await relogged.from('library_books').select('payload').eq('id',fixture.bookId).single()).payload.shelfLocation,'DEMO-VERIFIED');
  pass(stage);
  evidence.success=true;
} catch(error) {
  await db.query('rollback').catch(()=>{});
  evidence.success=false; evidence.failure={stage,code:error.code??'ASSERTION_FAILED'};
  console.error(JSON.stringify(evidence.failure));process.exitCode=1;
} finally {
  await db.end().catch(()=>{});
  for(const client of Object.values(clients)) client.auth.stopAutoRefresh();
  const file=`test-results/showcase-auth-acceptance-${Date.now()}.json`;
  await writeFile(file,JSON.stringify({...evidence,controlled_school_ids:[fixture.school,fixture.otherSchool],controlled_record_ids:{student:fixture.studentId,book:fixture.bookId}},null,2),{flag:'wx'});
  console.log(JSON.stringify({success:evidence.success,checks:evidence.checks.length,evidence:file}));
}
