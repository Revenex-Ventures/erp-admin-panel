// Proposed synthetic recovery policy. Real Auth factors, deployed Edge and hosted RLS.
// Only a newly created test Principal is recovered. Never target a pre-existing customer.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env = parseEnv(await readFile('.env.local', 'utf8'));
const path = '.local/showcase-auth-acceptance.json';
const fixture = JSON.parse(await readFile(path, 'utf8'));
const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const clients = [];
const evidence = { observed_at: new Date().toISOString(), policy: 'Proposed synthetic school configuration; independent VERIFY/APPROVE administrators', checks: [] };
let stage = 'connect';
const ok = result => { if (result.error) throw Object.assign(new Error(), { code: result.error.code ?? String(result.status) }); return result.data; };
const remember = () => writeFile(path, JSON.stringify(fixture, null, 2), { mode: 0o600 });
const pass = () => { evidence.checks.push(stage); console.log(`PASS ${stage}`); };
async function login(name, mfa = true) {
  const user = fixture.users[name];
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }); clients.push(client);
  ok(await client.auth.signInWithPassword({ email: user.email, password: user.password }));
  if (mfa) {
    if (!user.factorId) {
      const enrolled = ok(await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Synthetic recovery acceptance' }));
      user.factorId = enrolled.id; user.totpSecret = enrolled.totp.secret; await remember();
    }
    ok(await client.auth.mfa.challengeAndVerify({ factorId: user.factorId, code: totp(user.totpSecret) }));
  }
  return client;
}
async function edge(client, body) {
  const { session } = ok(await client.auth.getSession());
  const response = await fetch(`${env.VITE_SUPABASE_URL}/functions/v1/admin-accounts`, { method: 'POST', headers: {
    apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json',
  }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  return { status: response.status, data: await response.json().catch(() => null) };
}
const start = (client, target) => edge(client, { action: 'recovery_start', user_id: target, evidence_ref: `SYNTH_${fixture.suffix}`, attested: true });
const denyReads = async client => { const result = await client.from('students').select('id'); assert(result.error || result.data.length === 0); };
try {
  await db.connect();
  assert(!fixture.recoveryComplete, 'This one-time acceptance already completed; preserve its history.');
  const principal = await login('principal');
  const verifier = await login('admin');
  const approver = await login('approver');
  const other = await login('otherPrincipal');
  stage = 'create dedicated synthetic recovery target and explicit school authorities';
  if (!fixture.users.recoveryPrincipal) {
    const user = { email: `recovery.principal.${fixture.suffix}@showcase.invalid`, password: `Rv!${randomBytes(24).toString('base64url')}` };
    const created = await edge(principal, { action: 'create', role: 'ADMIN', name: 'Synthetic Recovery Principal', ...user });
    assert.equal(created.status, 200); fixture.users.recoveryPrincipal = { ...user, id: created.data.user_id }; await remember();
  }
  const target = fixture.users.recoveryPrincipal;
  assert.equal((await db.query("update public.profiles set role='PRINCIPAL' where id=$1 and school_id=$2 and email=$3 returning id", [target.id, fixture.school, target.email])).rowCount, 1);
  await db.query("insert into erp_private.principal_recovery_authorities(school_id,user_id,authority) values($1,$2,'VERIFY'),($1,$3,'APPROVE') on conflict(school_id,user_id) do nothing", [fixture.school, fixture.users.admin.id, fixture.users.approver.id]);
  const oldTarget = await login('recoveryPrincipal');
  assert(ok(await oldTarget.from('students').select('id')).length > 0); pass();
  stage = 'self approval unconfigured Principal and foreign school are denied';
  assert.equal((await edge(oldTarget, { action: 'recovery_list' })).status, 403);
  assert.equal((await edge(principal, { action: 'recovery_list' })).status, 403);
  assert.equal((await start(verifier, fixture.users.otherPrincipal.id)).status, 403);
  assert.equal((await edge(other, { action: 'recovery_list' })).status, 403); pass();
  stage = 'duplicate case and verifier self approval denied; independent rejection persists';
  const rejected = await start(verifier, target.id); assert.equal(rejected.status, 200);
  assert.equal((await start(verifier, target.id)).status, 409);
  assert.equal((await edge(verifier, { action: 'recovery_approve', case_id: rejected.data.id, attested: true })).status, 403);
  assert.equal((await edge(approver, { action: 'recovery_reject', case_id: rejected.data.id })).data.state, 'REJECTED');
  assert.equal((await edge(approver, { action: 'recovery_approve', case_id: rejected.data.id, attested: true })).status, 409); pass();
  stage = 'expired synthetic approval cannot remove any factor';
  const expired = await start(verifier, target.id); assert.equal(expired.status, 200);
  await db.query("update erp_private.principal_recovery_cases set expires_at=now()-interval '1 second' where id=$1 and target_id=$2", [expired.data.id, target.id]);
  assert.equal((await edge(approver, { action: 'recovery_approve', case_id: expired.data.id, attested: true })).status, 409);
  assert.equal((await db.query('select state from erp_private.principal_recovery_cases where id=$1', [expired.data.id])).rows[0].state, 'EXPIRED');
  assert(ok(await oldTarget.auth.mfa.listFactors()).totp.some(factor => factor.id === target.factorId)); pass();
  stage = 'concurrent recovery creation allows one pending case';
  const contenders = await Promise.all([start(verifier, target.id), start(verifier, target.id)]);
  assert.equal(contenders.filter(item => item.status === 200).length, 1);
  assert.equal(contenders.filter(item => item.status === 409).length, 1);
  const pending = contenders.find(item => item.status === 200).data; fixture.recoveryCaseId = pending.id; await remember(); pass();
  stage = 'interrupted execution lease fences old sessions and can safely resume';
  const claim = (await db.query("select public.principal_recovery_manage($1,'aal2','claim',null,$2,null,null) value", [fixture.users.approver.id, pending.id])).rows[0].value;
  assert.equal(claim.state, 'APPLYING'); await denyReads(oldTarget);
  assert.equal((await edge(approver, { action: 'recovery_approve', case_id: pending.id, attested: true })).status, 409);
  await db.query("update erp_private.principal_recovery_cases set lease_until=now()-interval '1 second' where id=$1 and target_id=$2", [pending.id, target.id]); pass();
  stage = 'real Auth factor removal completes once through deployed independent approval';
  const approvals = await Promise.all([edge(approver, { action: 'recovery_approve', case_id: pending.id, attested: true }), edge(approver, { action: 'recovery_approve', case_id: pending.id, attested: true })]);
  assert.equal(approvals.filter(item => item.status === 200).length, 1);
  assert.equal(approvals.filter(item => item.status === 409).length, 1);
  assert.equal((await db.query('select state from erp_private.principal_recovery_cases where id=$1', [pending.id])).rows[0].state, 'COMPLETE');
  await denyReads(oldTarget);
  const fresh = await login('recoveryPrincipal', false);
  assert.equal(ok(await fresh.auth.mfa.listFactors()).totp.length, 0);
  await denyReads(fresh);
  assert.equal(ok(await fresh.from('profiles').select('id').eq('id', target.id)).length, 1); pass();
  stage = 'new authenticator required and old JWT remains fenced';
  const enrolled = ok(await fresh.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Synthetic replacement authenticator' }));
  target.factorId = enrolled.id; target.totpSecret = enrolled.totp.secret; await remember();
  await new Promise(resolve => setTimeout(resolve, 1500));
  ok(await fresh.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) }));
  assert(ok(await fresh.from('students').select('id')).length > 0); await denyReads(oldTarget);
  assert.equal((await edge(approver, { action: 'recovery_approve', case_id: pending.id, attested: true })).status, 409);
  const audit = (await db.query("select action from public.audit_logs where school_id=$1 and record_id=$2 and action like 'PRINCIPAL_RECOVERY_%'", [fixture.school, pending.id])).rows;
  assert.equal(audit.filter(row => row.action === 'PRINCIPAL_RECOVERY_COMPLETED').length, 1);
  fixture.recoveryComplete = true; await remember(); pass();
  evidence.success = true;
} catch (error) {
  evidence.success = false; evidence.failure = { stage, code: error.code ?? 'ASSERTION_FAILED', actual: error.actual, expected: error.expected };
  console.error(JSON.stringify(evidence.failure)); process.exitCode = 1;
} finally {
  await db.end().catch(() => {}); for (const client of clients) client.auth.stopAutoRefresh();
  const file = `test-results/showcase-recovery-acceptance-${Date.now()}.json`;
  await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: file }));
}
