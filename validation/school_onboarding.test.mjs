// Proposed synthetic operator-reviewed school onboarding (migration 45).
// Verifies request state, independent operator decision, ownership evidence,
// idempotency, RLS/cross-requester denial and canonical provision_school reuse.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { startPg } from './lib/pgharness.mjs';

const db = await startPg({ seed: false });
const requester = '11111111-1111-4111-8111-111111111111';
const requester2 = '22222222-2222-4222-8222-222222222222';
const unconfirmed = '33333333-3333-4333-8333-333333333333';
const operator = '44444444-4444-4444-8444-444444444444';
const submit = 'select public.submit_school_onboarding($1,$2,$3,$4,$5,$6) as request';
const review = 'select public.review_school_onboarding($1::uuid,$2::uuid,$3,$4,$5) as decision';
const activate = 'select public.activate_school_onboarding($1::uuid,$2::uuid,$3) as activation';
const base = ['onboard_school', 'Onboard Synthetic School', 'onboard_session', 'Onboard 2026-27', 'Requesting Principal', 'Synthetic ownership attestation ref 001'];

async function asRole(role, sql, params = []) {
  const c = await db.pool.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${role}`);
    const { rows } = await c.query(sql, params);
    await c.query('commit');
    return rows;
  } catch (error) {
    await c.query('rollback');
    throw error;
  } finally { c.release(); }
}

try {
  await db.q(`insert into auth.users (id,email,email_confirmed_at) values
    ($1,'request@example.test',now()), ($2,'request2@example.test',now()),
    ($3,'unconfirmed@example.test',null), ($4,'operator@example.test',now())`,
    [requester, requester2, unconfirmed, operator]);

  await assert.rejects(asRole('anon', submit, base), { code: '42501' });
  await assert.rejects(db.asUser(unconfirmed, submit, base), { code: '42501' });
  assert.deepEqual(await db.q('select id from public.school_onboarding_requests'), []);

  const first = (await db.asUser(requester, submit, base))[0].request;
  assert.equal(first.state, 'SUBMITTED');
  assert.equal(first.created, true);
  assert.equal(first.version, 1);
  const requestId = first.request_id;

  const again = (await db.asUser(requester, submit, base))[0].request;
  assert.equal(again.request_id, requestId);
  assert.equal(again.created, false);
  assert.equal(again.idempotent, true);
  assert.equal((await db.q('select count(*)::int as n from public.school_onboarding_requests'))[0].n, 1);

  await assert.rejects(db.asUser(requester, submit, [...base.slice(0, 1), 'Changed School Name', ...base.slice(2)]), { code: '23505' });

  await assert.rejects(db.asUser(requester, `insert into public.school_onboarding_requests
    (requester_id,school_id,school_name,session_id,session_name,principal_name,principal_email,ownership_evidence)
    values ($1,'x_school','X School','x_session','X Session','X Principal','x@example.test','evidence 001')`, [requester]), { code: '42501' });
  await assert.rejects(db.asUser(requester, "update public.school_onboarding_requests set school_name='Hijacked'"), { code: '42501' });
  await assert.rejects(db.asUser(requester, 'delete from public.school_onboarding_requests'), { code: '42501' });

  assert.deepEqual(await db.asUser(requester2, 'select id from public.school_onboarding_requests'), []);
  assert.equal((await db.asUser(requester, 'select id, state, ownership_evidence from public.school_onboarding_requests')).length, 1);

  await assert.rejects(db.asUser(requester, review, [requestId, operator, 'APPROVED', 'ok', 1]), { code: '42501' });
  await assert.rejects(db.q(review, [requestId, requester, 'APPROVED', 'self approval', 1]), { code: '42501' });
  await assert.rejects(db.q(review, [requestId, unconfirmed, 'APPROVED', 'unconfirmed', 1]), { code: '42501' });
  await assert.rejects(db.q(review, [requestId, operator, 'MAYBE', 'bad decision', 1]), { code: '22023' });
  await assert.rejects(db.q(review, [requestId, operator, 'REJECTED', '', 1]), { code: '22023' });
  await assert.rejects(db.q(review, [requestId, operator, 'APPROVED', 'ok', 99]), { code: '40001' });

  const approved = (await db.q(review, [requestId, operator, 'APPROVED', 'Evidence checked', 1]))[0].decision;
  assert.equal(approved.state, 'APPROVED');
  assert.equal(approved.version, 2);
  assert.equal(approved.decided_by, operator);

  const second = (await db.asUser(requester2, submit, ['onboard_school_two', 'Second Onboard School', 'onboard_session_two', 'Second 2026-27', 'Second Principal', 'Synthetic attestation for second school']))[0].request;
  assert.equal(second.state, 'SUBMITTED');

  await assert.rejects(db.q(activate, [second.request_id, operator, 1]), { code: '23514' });
  await assert.rejects(db.q(activate, [requestId, requester, 2]), { code: '42501' });
  await assert.rejects(db.q(activate, [requestId, operator, 99]), { code: '40001' });

  const activated = (await db.q(activate, [requestId, operator, 2]))[0].activation;
  assert.equal(activated.state, 'ACTIVATED');
  assert.equal(activated.school_id, base[0]);
  assert.equal(activated.session_id, base[2]);
  assert.equal(activated.principal_id, requester);
  assert.equal((await db.q('select id from public.schools where id=$1', [base[0]])).length, 1);
  assert.deepEqual(await db.q('select role, school_id, session_id from public.profiles where id=$1', [requester]),
    [{ role: 'PRINCIPAL', school_id: base[0], session_id: base[2] }]);

  const idempotent = (await db.q(activate, [requestId, operator, 3]))[0].activation;
  assert.equal(idempotent.idempotent, true);
  assert.equal(idempotent.state, 'ACTIVATED');

  await assert.rejects(db.asUser(requester, submit, ['third_school', 'Third Synthetic School', 'third_session', 'Third 2026-27', 'Same Principal', 'Synthetic attestation for third school']), { code: '23505' });
  await assert.rejects(db.q(review, [requestId, operator, 'APPROVED', 'again', 3]), { code: '23514' });
  await assert.rejects(db.asUser(requester2, submit, [base[0], 'Duplicate School ID', 'another_session', 'Another 2026-27', 'Duplicate Principal', 'Synthetic attestation duplicate']), { code: '23505' });

  assert.equal((await db.asUser(requester2, 'select id from public.school_onboarding_requests')).length, 1);
  assert.equal((await db.asUser(requester2, 'select id from public.school_onboarding_requests'))[0].id, second.request_id);
  assert.equal((await db.asUser(requester2, 'select id from public.schools')).length, 0);

  const rejected = (await db.q(review, [second.request_id, operator, 'REJECTED', 'Evidence does not match the named school', 1]))[0].decision;
  assert.equal(rejected.state, 'REJECTED');
  assert.equal(rejected.version, 2);
  const reopened = (await db.asUser(requester2, submit, ['onboard_school_three', 'Third Onboard School', 'onboard_session_three', 'Third 2026-27', 'Third Principal', 'Corrected ownership attestation ref 002']))[0].request;
  assert.equal(reopened.request_id, second.request_id);
  assert.equal(reopened.state, 'SUBMITTED');
  assert.equal(reopened.reopened, true);
  assert.equal(reopened.version, 3);
  assert.equal((await db.q('select count(*)::int as n from public.school_onboarding_requests'))[0].n, 2);

  assert.deepEqual(await db.q("select action, actor_id from public.audit_logs where school_id=$1 order by action", [base[0]]),
    [{ action: 'OPERATOR_ACTIVATED_SCHOOL_ONBOARDING', actor_id: operator },
      { action: 'OPERATOR_PROVISIONED_SCHOOL', actor_id: null }]);

  const localDir = await mkdtemp(resolve('.local', 'onboarding-cli-'));
  const runCli = (file, args) => spawnSync(process.execPath,
    ['--liftoff-only', 'scripts/provision-school.mjs', join(localDir, file), ...args],
    { env: { ...process.env, SHOWCASE_DB_URL: db.url }, encoding: 'utf8', timeout: 60000 });
  try {
    await writeFile(join(localDir, 'review.json'), JSON.stringify({
      request_id: second.request_id, operator_id: operator, decision: 'APPROVED', note: 'CLI operator checked evidence', expected_version: 3,
    }));
    const preflight = runCli('review.json', ['--review']);
    assert.equal(preflight.status, 0, preflight.stderr);
    assert.equal(JSON.parse(preflight.stdout).applied, false);
    assert.equal((await db.q('select state from public.school_onboarding_requests where id=$1', [second.request_id]))[0].state, 'SUBMITTED');

    const approved = runCli('review.json', ['--review', '--apply']);
    assert.equal(approved.status, 0, approved.stderr);
    assert.equal(JSON.parse(approved.stdout).state, 'APPROVED');

    await writeFile(join(localDir, 'self.json'), JSON.stringify({
      request_id: second.request_id, operator_id: requester2, decision: 'APPROVED', note: 'self', expected_version: 4,
    }));
    const denied = runCli('self.json', ['--review']);
    assert.notEqual(denied.status, 0);

    await writeFile(join(localDir, 'activate.json'), JSON.stringify({
      request_id: second.request_id, operator_id: operator, expected_version: 4,
    }));
    const activatePreflight = runCli('activate.json', ['--activate']);
    assert.equal(activatePreflight.status, 0, activatePreflight.stderr);
    assert.equal(JSON.parse(activatePreflight.stdout).applied, false);

    const activatedCli = runCli('activate.json', ['--activate', '--apply']);
    assert.equal(activatedCli.status, 0, activatedCli.stderr);
    assert.equal(JSON.parse(activatedCli.stdout).state, 'ACTIVATED');
    assert.equal((await db.q('select id from public.schools where id=$1', ['onboard_school_three'])).length, 1);
    assert.equal((await db.q('select role from public.profiles where id=$1', [requester2]))[0].role, 'PRINCIPAL');

    const repeat = runCli('activate.json', ['--activate', '--apply']);
    assert.equal(repeat.status, 0, repeat.stderr);
    assert.equal(JSON.parse(repeat.stdout).idempotent, true);
  } finally {
    await rm(localDir, { recursive: true, force: true });
  }

  console.log('School onboarding verified: confirmed-only submit, ownership evidence, idempotent retries, independent decision, RLS read-own/denied writes, approved-only activation, canonical provisioning, audit and operator CLI.');
} finally {
  await db.stop();
}
