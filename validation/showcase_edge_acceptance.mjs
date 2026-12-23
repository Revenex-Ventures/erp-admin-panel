// Actual deployed Edge acceptance. Controlled synthetic identities only. No provider calls.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env = parseEnv(await readFile('.env.local', 'utf8'));
assert.equal(new URL(env.VITE_SUPABASE_URL).hostname, 'nhaxnuaxyqkgnlkwpqkw.supabase.co');
const fixturePath = '.local/showcase-auth-acceptance.json';
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const clients = [];
const evidence = { observed_at: new Date().toISOString(), transport: 'Actual deployed Edge Functions and GoTrue JWTs', checks: [] };
let stage = 'connect';
const ok = result => { if (result.error) throw Object.assign(new Error(), { code: result.error.code ?? String(result.status) }); return result.data; };
const remember = () => writeFile(fixturePath, JSON.stringify(fixture, null, 2), { mode: 0o600 });
const pass = () => { evidence.checks.push(stage); console.log(`PASS ${stage}`); };
async function login(name, mfa = false) {
  const user = fixture.users[name];
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  clients.push(client);
  ok(await client.auth.signInWithPassword({ email: user.email, password: user.password }));
  if (mfa) ok(await client.auth.mfa.challengeAndVerify({ factorId: user.factorId, code: totp(user.totpSecret) }));
  return client;
}
async function edge(name, body, client, origin) {
  const session = client ? ok(await client.auth.getSession()).session : null;
  const response = await fetch(`${env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST', headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json',
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}), ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}
try {
  await db.connect();
  const principal = await login('principal', true);
  const aal1 = await login('admin');
  const parent = await login('parent', true);
  const finance = await login('accountant', true);
  const other = await login('otherPrincipal', true);
  stage = 'deployed account list and independent school scope';
  const listed = await edge('admin-accounts', { action: 'list' }, principal);
  assert.equal(listed.status, 200, `Account list HTTP ${listed.status}`);
  assert(listed.data.accounts.some(account => account.id === fixture.users.principal.id));
  assert(!listed.data.accounts.some(account => account.id === fixture.users.otherPrincipal.id));
  const expected = (await db.query('select id from public.profiles where school_id=$1 and session_id=$2', [fixture.school, fixture.session])).rows.map(row => row.id).sort();
  assert.deepEqual(listed.data.accounts.map(account => account.id).sort(), expected); pass();
  stage = 'account endpoint rejects anonymous AAL1 and Parent callers';
  assert.equal((await edge('admin-accounts', { action: 'list' })).status, 401);
  assert.equal((await edge('admin-accounts', { action: 'list' }, aal1)).status, 403);
  assert.equal((await edge('admin-accounts', { action: 'list' }, parent)).status, 403); pass();
  stage = 'foreign school account visibility and mutation denial';
  const foreign = await edge('admin-accounts', { action: 'list' }, other);
  assert.equal(foreign.status, 200);
  assert(!foreign.data.accounts.some(account => account.id === fixture.users.principal.id));
  assert.equal((await edge('admin-accounts', { action: 'set_active', user_id: fixture.users.teacher.id, active: false }, other)).status, 404); pass();
  stage = 'create synthetic account through deployed Auth administration';
  if (!fixture.users.edgeTeacher) {
    const user = { email: `edge.teacher.${fixture.suffix}@showcase.invalid`, password: `Rv!${randomBytes(24).toString('base64url')}` };
    const created = await edge('admin-accounts', { action: 'create', role: 'TEACHER', name: 'Synthetic Edge Teacher', ...user }, principal);
    assert.equal(created.status, 200);
    fixture.users.edgeTeacher = { ...user, id: created.data.user_id }; await remember();
  }
  const newUser = fixture.users.edgeTeacher;
  assert.equal((await db.query('select school_id from public.profiles where id=$1', [newUser.id])).rows[0].school_id, fixture.school);
  let teacher = await login('edgeTeacher'); pass();
  stage = 'deployed account deactivation cuts existing JWT and reactivation restores access';
  try {
    assert.equal((await edge('admin-accounts', { action: 'set_active', user_id: newUser.id, active: false }, principal)).status, 200);
    assert.equal(ok(await teacher.from('students').select('id')).length, 0);
    assert((await db.query('select deactivated_at from public.profiles where id=$1', [newUser.id])).rows[0].deactivated_at);
  } finally {
    assert.equal((await edge('admin-accounts', { action: 'set_active', user_id: newUser.id, active: true }, principal)).status, 200);
  }
  assert.equal((await db.query('select deactivated_at from public.profiles where id=$1', [newUser.id])).rows[0].deactivated_at, null); pass();
  stage = 'deployed synthetic password reset and sign-in';
  const reset = await edge('admin-accounts', { action: 'reset_password', user_id: newUser.id }, principal);
  assert.equal(reset.status, 200);
  assert.equal(typeof reset.data.temporary_password, 'string');
  fixture.users.edgeTeacher.password = reset.data.temporary_password; await remember();
  teacher = await login('edgeTeacher'); pass();
  stage = 'School Code Login ID authenticates through deployed resolver';
  const code = `SV${fixture.suffix.replace(/[^a-z0-9]/gi, '').slice(0, 9)}`.toUpperCase();
  ok(await principal.rpc('set_school_login_code', { p_code: code }));
  ok(await principal.rpc('assign_login_id', { p_user: newUser.id, p_login_id: 'EDGE.TEACHER' }));
  const identified = await edge('login-id', { school_code: code, login_id: 'EDGE.TEACHER', password: newUser.password });
  assert.equal(identified.status, 200);
  assert.equal(typeof identified.data.access_token, 'string');
  const claims = JSON.parse(Buffer.from(identified.data.access_token.split('.')[1], 'base64url').toString());
  assert.equal(claims.sub, newUser.id);
  const wrong = await edge('login-id', { school_code: code, login_id: 'EDGE.TEACHER', password: 'intentionally-wrong-synthetic-password' });
  assert.equal(wrong.status, 401); assert(!JSON.stringify(wrong.data).includes(newUser.email)); pass();
  stage = 'deployed payment actor authorization denies Accountant without provider access';
  assert.equal((await edge('razorpay-payments', { action: 'create', fee_id: `enrollment_${fixture.studentId}` }, finance)).status, 403);
  assert.equal((await edge('razorpay-payments', { action: 'create', fee_id: `enrollment_${fixture.studentId}` }, aal1)).status, 403); pass();
  stage = 'authorized Parent reaches reservation contract but synthetic opt-out prevents provider work';
  const enabled = (await db.query('select online_test_payments from public.school_payment_settings where school_id=$1', [fixture.school])).rows[0]?.online_test_payments ?? false;
  assert.equal(enabled, false);
  const before = (await db.query('select count(*)::int n from public.razorpay_orders where school_id=$1', [fixture.school])).rows[0].n;
  assert.equal((await edge('razorpay-payments', { action: 'create', fee_id: `enrollment_${fixture.studentId}` }, parent)).status, 409);
  assert.equal((await db.query('select count(*)::int n from public.razorpay_orders where school_id=$1', [fixture.school])).rows[0].n, before); pass();
  stage = 'disabled provider integrations fail closed';
  for (const [name, body] of [['auth-email', {}], ['payment-refunds', { action: 'status', reference: '00000000-0000-0000-0000-000000000000' }], ['push-dispatch', {}]]) {
    assert.equal((await edge(name, body, principal)).status, 503);
  } pass();
  stage = 'approved preflight and foreign browser origin enforcement';
  for (const name of ['admin-accounts', 'razorpay-payments', 'inspect-document', 'payment-refunds']) {
    stage = `approved preflight and foreign browser origin enforcement: ${name}`;
    const response = await fetch(`${env.VITE_SUPABASE_URL}/functions/v1/${name}`, { method: 'OPTIONS', headers: {
      Origin: 'https://erp-admin-panel-tawny.vercel.app', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, apikey, content-type',
    }, signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 204); assert.equal(response.headers.get('access-control-allow-origin'), 'https://erp-admin-panel-tawny.vercel.app');
    assert.equal((await edge(name, {}, principal, 'https://foreign.example.invalid')).status, 403);
  } pass();
  evidence.success = true;
} catch (error) {
  evidence.success = false; evidence.failure = { stage, code: error.code ?? 'ASSERTION_FAILED', actual: error.actual, expected: error.expected };
  console.error(JSON.stringify(evidence.failure)); process.exitCode = 1;
} finally {
  await db.end().catch(() => {}); for (const client of clients) client.auth.stopAutoRefresh();
  const file = `test-results/showcase-edge-acceptance-${Date.now()}.json`;
  await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: file }));
}
