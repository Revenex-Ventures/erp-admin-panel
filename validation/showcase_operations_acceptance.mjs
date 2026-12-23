// Existing ERP module contracts, real GoTrue/PostgREST, synthetic tenant only.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env = parseEnv(await readFile('.env.local', 'utf8'));
const fixturePath = '.local/showcase-auth-acceptance.json';
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const clients = [];
const evidence = { observed_at: new Date().toISOString(), authentication: 'Actual GoTrue JWT and PostgREST', checks: [] };
let stage = 'connect';
const ok = result => { if (result.error) throw Object.assign(new Error(), { code: result.error.code ?? String(result.status) }); return result.data; };
const pass = () => { evidence.checks.push(stage); console.log(`PASS ${stage}`); };
async function login(name, mfa = false) {
  const user = fixture.users[name];
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }); clients.push(client);
  ok(await client.auth.signInWithPassword({ email: user.email, password: user.password }));
  if (mfa) ok(await client.auth.mfa.challengeAndVerify({ factorId: user.factorId, code: totp(user.totpSecret) }));
  return client;
}
try {
  await db.connect();
  const principal = await login('principal', true), parent = await login('parent'), teacher = await login('teacher'), accountant = await login('accountant', true), other = await login('otherPrincipal', true);
  stage = 'school notice authoritative identity retry and recipient inbox';
  const noticeId = `synthetic_notice_${fixture.suffix}`;
  const previous = (await db.query('select version from public.notices where id=$1 and school_id=$2', [noticeId, fixture.school])).rows[0]?.version ?? 0;
  const args = { p_id: noticeId, p_payload: { title: 'Synthetic school verification notice', content: 'Synthetic recipients only. No external delivery.', category: 'CIRCULAR' }, p_audience: 'All School', p_section: null, p_expected_version: previous };
  const notice = ok(await principal.rpc('write_notice', args));
  const retry = ok(await principal.rpc('write_notice', args)); assert.equal(notice.version, retry.version);
  assert.equal((await db.query('select created_by from public.notices where id=$1', [noticeId])).rows[0].created_by, fixture.users.principal.id);
  assert.equal(ok(await other.from('notices').select('id').eq('id', noticeId)).length, 0);
  const inbox = ok(await parent.from('notifications').select('id,event_key,is_read').eq('actionable_id', noticeId).eq('event_key', `notice:${noticeId}:${notice.version}`));
  assert.equal(inbox.length, 1); pass();
  stage = 'recipient-only inbox read acknowledgement and no external push';
  ok(await parent.from('notifications').update({ is_read: true }).eq('id', inbox[0].id));
  assert.equal((await db.query('select is_read from public.notifications where id=$1', [inbox[0].id])).rows[0].is_read, true);
  assert.equal(ok(await other.from('notifications').select('id').eq('id', inbox[0].id)).length, 0); pass();
  stage = 'teacher leave request leadership decision retry and audit';
  const leaveId = `synthetic_leave_${fixture.suffix}`;
  const leave = { p_id: leaveId, p_type: 'Personal Leave', p_start: '2026-12-15', p_end: '2026-12-15', p_reason: 'Synthetic verification only' };
  ok(await teacher.rpc('request_leave', leave)); ok(await teacher.rpc('request_leave', leave));
  assert.equal((await other.rpc('decide_leave', { p_id: leaveId, p_status: 'APPROVED', p_remark: 'Denied cross-school test' })).error?.code, '42501');
  ok(await principal.rpc('decide_leave', { p_id: leaveId, p_status: 'APPROVED', p_remark: 'Synthetic verified approval' }));
  ok(await principal.rpc('decide_leave', { p_id: leaveId, p_status: 'APPROVED', p_remark: 'Synthetic verified approval' }));
  const saved = (await db.query('select owner_id,payload from public.leave_requests where id=$1', [leaveId])).rows[0];
  assert.equal(saved.owner_id, fixture.users.teacher.id); assert.equal(saved.payload.status, 'APPROVED');
  assert((await db.query("select count(*)::int n from public.audit_logs where school_id=$1 and table_name='leave_requests' and record_id=$2", [fixture.school, leaveId])).rows[0].n > 0); pass();
  stage = 'event and inventory create update revision and isolation';
  for (const [table, payload] of [
    ['events', { title: 'Synthetic showcase event', date: '15 Dec 2026', time: '09:00', category: 'OTHER', location: 'Synthetic campus' }],
    ['inventory', { itemName: 'Synthetic verification asset', quantity: 2, category: 'Synthetic equipment', condition: 'Good', location: 'Synthetic store' }],
  ]) {
    const saved = ok(await principal.rpc('save_catalog_record', { p_table: table, p_id: null, p_payload: payload, p_reason: 'Synthetic acceptance CREATE' }));
    ok(await principal.rpc('save_catalog_record', { p_table: table, p_id: saved.id, p_payload: { ...saved.payload, location: 'Synthetic verified location' }, p_reason: 'Synthetic acceptance UPDATE' }));
    assert.equal((await db.query(`select payload->>'location' location from public.${table} where id=$1 and school_id=$2`, [saved.id, fixture.school])).rows[0].location, 'Synthetic verified location');
    assert.equal(ok(await other.from(table).select('id').eq('id', saved.id)).length, 0);
    assert.equal((await db.query('select count(*)::int n from public.record_revisions where school_id=$1 and table_name=$2 and record_id=$3', [fixture.school, table, saved.id])).rows[0].n, 2);
  } pass();
  stage = 'fee concession changes billing but preserves authoritative payment fields';
  const feeId = `enrollment_${fixture.studentId}`;
  const before = ok(await principal.from('fee_records').select('payload').eq('id', feeId).single()).payload;
  const heads = ['tuitionFee', 'examFee', 'transportFee', 'labLibraryFee'].reduce((sum, field) => sum + (before[field] ?? 0), 0);
  const payload = { ...before, discountScholarship: 1000, scholarshipName: 'Synthetic showcase concession', totalFee: heads - 1000, status: (before.paidAmount ?? 0) > 0 ? 'PARTIAL' : 'PENDING' };
  ok(await principal.from('fee_records').update({ payload }).eq('id', feeId));
  const after = (await db.query('select payload from public.fee_records where id=$1', [feeId])).rows[0].payload;
  assert.equal(after.totalFee, heads - 1000); assert.equal(after.paidAmount, before.paidAmount); assert.deepEqual(after.transactions, before.transactions);
  const forged = await principal.from('fee_records').update({ payload: { ...after, paidAmount: (after.paidAmount ?? 0) + 100 } }).eq('id', feeId);
  assert(forged.error); assert.equal((await db.query('select payload from public.fee_records where id=$1', [feeId])).rows[0].payload.paidAmount, before.paidAmount); pass();
  stage = 'Accountant financial totals match independent SQL after concession';
  const totals = ok(await accountant.rpc('fee_totals'));
  const independent = (await db.query("select sum((payload->>'totalFee')::bigint)::text billed,sum((payload->>'paidAmount')::bigint)::text collected,count(*)::int records from public.fee_records where school_id=$1 and session_id=$2", [fixture.school, fixture.session])).rows[0];
  assert.equal(totals.billed, Number(independent.billed)); assert.equal(totals.collected, Number(independent.collected)); assert.equal(totals.records, independent.records);
  assert.equal((await parent.rpc('fee_totals')).error?.code, '42501'); pass();
  evidence.success = true;
} catch (error) {
  evidence.success = false; evidence.failure = { stage, code: error.code ?? 'ASSERTION_FAILED', actual: error.actual, expected: error.expected };
  console.error(JSON.stringify(evidence.failure)); process.exitCode = 1;
} finally {
  await db.end().catch(() => {}); for (const client of clients) client.auth.stopAutoRefresh();
  const file = `test-results/showcase-operations-acceptance-${Date.now()}.json`;
  await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: file }));
}
