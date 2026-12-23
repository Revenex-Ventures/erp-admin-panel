import assert from 'node:assert/strict';
import { startPg } from './lib/pgharness.mjs';

const db = await startPg({ seed: false });
const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const sql = 'select public.provision_school($1,$2,$3,$4,$5,$6,$7) as school';
const params = ['synthetic_school', 'Synthetic School', 'synthetic_session', 'Test 2026', first, 'Test Principal', 'principal@example.test'];

async function provision(role, values) {
  const client = await db.pool.connect();
  try {
    await client.query('begin');
    if (role === 'service_role') await client.query('set local role service_role');
    else await client.query('set local role anon');
    const { rows } = await client.query(sql, values);
    await client.query('commit');
    return rows[0].school;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

try {
  await db.q('insert into auth.users (id,email,email_confirmed_at) values ($1,$2,now()), ($3,$4,null)',
    [first, params[6], second, 'unconfirmed@example.test']);
  await assert.rejects(provision('anon', params), { code: '42501' });
  await assert.rejects(db.asUser(first, sql, params), { code: '42501' });
  await assert.rejects(provision('service_role', [...params.slice(0, 4), second, params[5], 'unconfirmed@example.test']), { code: '42501' });
  await assert.rejects(provision('service_role', [...params.slice(0, 6), 'unrelated@example.test']), { code: '42501' });
  assert.deepEqual(await db.q('select id from public.schools'), []);

  const [left, right] = await Promise.all([provision('service_role', params), provision('service_role', params)]);
  assert.deepEqual(left, { school_id: params[0], session_id: params[2], principal_id: first });
  assert.deepEqual(right, left);
  assert.deepEqual(await db.asUser(first, 'select id,role,school_id,session_id from public.profiles'), [
    { id: first, role: 'PRINCIPAL', school_id: params[0], session_id: params[2] },
  ]);
  assert.deepEqual(await db.asUser(second, 'select school_id from public.school_profile'), []);
  assert.deepEqual(await db.asUser(first, 'select school_id from public.school_profile'), [{ school_id: params[0] }]);
  assert.deepEqual(await db.q("select action,actor_id from public.audit_logs where action='OPERATOR_PROVISIONED_SCHOOL'"),
    [{ action: 'OPERATOR_PROVISIONED_SCHOOL', actor_id: null }]);

  await db.q('update auth.users set email_confirmed_at=now() where id=$1', [second]);
  await assert.rejects(provision('service_role', ['another_school', params[1], params[2], params[3], second, params[5], 'unconfirmed@example.test']), { code: '23505' });
  assert.deepEqual(await db.q("select id from public.schools where id='another_school'"), []);
  await assert.rejects(provision('service_role', ['another_school', params[1], 'another_session', ...params.slice(3)]), { code: '23505' });
  console.log('Operator provisioning verified with concurrent retries, authorization, tenant isolation and rollback.');
} finally {
  await db.stop();
}
