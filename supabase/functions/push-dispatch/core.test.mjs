// node --test supabase/functions/push-dispatch/core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFcmMessage, classifySend, handlePushRequest } from './core.mjs';

const TOKEN = 'device-token-1';
const DEVICE = { delivery_id: 'd1', token: TOKEN, platform: 'ANDROID', title: 'Fees due', message: 'Please pay', category: 'FEES', notification_id: 'n1', attempt: 1 };

function makeDeps(over = {}) {
  const calls = { claim: [], complete: [], revoke: [], send: [] };
  let deliveries = [DEVICE];
  const deps = {
    enabled: true,
    dispatchToken: 'dispatch-secret',
    now: () => 0,
    claim: async (limit) => { calls.claim.push(limit); return deliveries; },
    complete: async (...args) => { calls.complete.push(args); return true; },
    revoke: async (token, reason) => { calls.revoke.push([token, reason]); return 1; },
    send: async (message) => { calls.send.push(message); return { status: 200, body: { name: 'projects/p/messages/1' } }; },
    ...over,
  };
  return { deps, calls, setDeliveries: (rows) => { deliveries = rows; } };
}

const req = (body = {}, headers = {}) => new Request('https://fn.test/push-dispatch', {
  method: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'content-type': 'application/json', 'x-push-dispatch-token': 'dispatch-secret', ...headers },
});

test('missing or wrong dispatch token is refused before any database work', async () => {
  for (const headers of [{ 'x-push-dispatch-token': '' }, { 'x-push-dispatch-token': 'nope' }]) {
    const { deps, calls } = makeDeps();
    const res = await handlePushRequest(req({}, headers), deps);
    assert.equal(res.status, 401);
    assert.equal(calls.claim.length, 0);
  }
});

test('disabled function returns 503 and GET returns 405', async () => {
  assert.equal((await handlePushRequest(req(), makeDeps({ enabled: false }).deps)).status, 503);
  assert.equal((await handlePushRequest(new Request('https://fn.test/push-dispatch', { method: 'GET' }), makeDeps().deps)).status, 405);
});

test('a sent notification completes as SENT with the provider id', async () => {
  const { deps, calls } = makeDeps();
  const res = await handlePushRequest(req({ limit: 10 }), deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { claimed: 1, sent: 1, retried: 0, failed: 0, revoked: 0 });
  assert.deepEqual(calls.claim[0], 10);
  assert.deepEqual(calls.complete[0], ['d1', 'SENT', 'projects/p/messages/1', null, null, 1]);
  const sent = calls.send[0];
  assert.equal(sent.token, TOKEN);
  assert.equal(sent.notification.title, 'Revenex');
  assert.equal(sent.notification.body, 'You have a new school notification.');
  assert.equal(sent.data.notification_id, 'n1');
  assert.equal(sent.android.priority, 'HIGH');
});

test('an unregistered token is revoked and not retried', async () => {
  const { deps, calls } = makeDeps({
    send: async () => ({ status: 404, body: { error: { status: 'NOT_FOUND', details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' }] } } }),
  });
  const body = await (await handlePushRequest(req(), deps)).json();
  assert.equal(body.revoked, 1);
  assert.deepEqual(calls.revoke[0], [TOKEN, 'FCM_UNREGISTERED']);
  assert.deepEqual(calls.complete[0], ['d1', 'FAILED', null, 'TOKEN_INVALID', null, 1]);
});

test('rate limit and server errors schedule a retry', async () => {
  const rates = makeDeps({ send: async () => ({ status: 429, body: null, retryAfter: '30' }) });
  await handlePushRequest(req(), rates.deps);
  assert.deepEqual(rates.calls.complete[0], ['d1', 'FAILED', null, 'FCM_429', 30, 1]);

  const outage = makeDeps({ send: async () => ({ status: 503, body: null }) });
  await handlePushRequest(req(), outage.deps);
  assert.deepEqual(outage.calls.complete[0], ['d1', 'FAILED', null, 'FCM_503', 60, 1]);
});

test('an invalid payload does not revoke a healthy token', async () => {
  const { deps, calls } = makeDeps({ send: async () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT' } } }) });
  const body = await (await handlePushRequest(req(), deps)).json();
  assert.equal(body.revoked, 0);
  assert.equal(body.failed, 1);
  assert.equal(calls.revoke.length, 0);
});

test('a permanent client error fails without retry', async () => {
  const { deps, calls } = makeDeps({ send: async () => ({ status: 400, body: { error: { status: 'FAILED_PRECONDITION' } } }) });
  const body = await (await handlePushRequest(req(), deps)).json();
  assert.equal(body.failed, 1);
  assert.deepEqual(calls.complete[0], ['d1', 'FAILED', null, 'FCM_400', null, 1]);
});

test('a transport exception retries instead of crashing the batch', async () => {
  const { deps, calls } = makeDeps({ send: async () => { throw new Error('network down with secret'); } });
  const res = await handlePushRequest(req(), deps);
  assert.equal(res.status, 200);
  const text = await res.text();
  const body = JSON.parse(text);
  assert.equal(body.retried, 1);
  assert.deepEqual(calls.complete[0], ['d1', 'FAILED', null, 'TRANSPORT', 60, 1]);
  assert.ok(!text.includes('secret'));
});

test('a row without a token is skipped', async () => {
  const { deps, calls, setDeliveries } = makeDeps();
  setDeliveries([{ ...DEVICE, token: null }]);
  await handlePushRequest(req(), deps);
  assert.deepEqual(calls.complete[0], ['d1', 'SKIPPED', null, 'NO_TOKEN', null, 1]);
  assert.equal(calls.send.length, 0);
});

test('batch size is clamped and malformed bodies use the default', async () => {
  for (const [body, expected] of [[{ limit: 500 }, 50], [{ limit: 0 }, 25], ['nonsense', 25], ['', 25]]) {
    const { deps, calls } = makeDeps();
    await handlePushRequest(req(body), deps);
    assert.equal(calls.claim[0], expected);
  }
});

test('an empty queue returns zeroes', async () => {
  const { deps, setDeliveries } = makeDeps();
  setDeliveries([]);
  assert.deepEqual(await (await handlePushRequest(req(), deps)).json(), { claimed: 0, sent: 0, retried: 0, failed: 0, revoked: 0 });
});

test('a failed claim returns 503 without leaking details', async () => {
  const { deps } = makeDeps({ claim: async () => { throw new Error('db secret detail'); } });
  const res = await handlePushRequest(req(), deps);
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes('secret'));
});

test('a batch continues after one delivery throws', async () => {
  const { deps, calls, setDeliveries } = makeDeps();
  setDeliveries([{ ...DEVICE, delivery_id: 'd1' }, { ...DEVICE, delivery_id: 'd2', token: 'device-token-2' }]);
  let n = 0;
  deps.send = async () => { n += 1; if (n === 1) throw new Error('boom'); return { status: 200, body: { name: 'ok' } }; };
  const body = await (await handlePushRequest(req(), deps)).json();
  assert.deepEqual(body, { claimed: 2, sent: 1, retried: 1, failed: 0, revoked: 0 });
  assert.equal(calls.complete.length, 2);
});

test('message fields are clipped and data values are strings', () => {
  const message = buildFcmMessage({ token: 't', title: 'x'.repeat(500), message: 'y'.repeat(2000), category: 'FEES', notification_id: 'n1' });
  assert.equal(message.notification.title, 'Revenex');
  assert.equal(message.notification.body, 'You have a new school notification.');
  assert.ok(!JSON.stringify(message).includes('xxxxx'));
  assert.ok(!JSON.stringify(message).includes('yyyyy'));
  assert.equal(typeof message.data.notification_id, 'string');
});

test('classifySend maps edge statuses', () => {
  assert.deepEqual(classifySend({ status: 200, body: { name: 'id' } }), { outcome: 'SENT', providerId: 'id' });
  assert.equal(classifySend({ status: 410, body: null }).outcome, 'FAILED');
  assert.equal(classifySend({ status: 500, body: null }).outcome, 'RETRY');
  assert.equal(classifySend({ status: 404, body: null }).outcome, 'FAILED');
});

test('queue persistence failures return a sanitized 503, never silent success', async () => {
  for (const complete of [async () => { throw new Error('private database detail'); }, async () => false]) {
    const { deps } = makeDeps({ complete });
    const res = await handlePushRequest(req(), deps);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.persistence_errors, 1);
    assert.ok(!JSON.stringify(body).includes('private'));
  }
});

test('a broken claim response is not represented as an empty successful queue', async () => {
  assert.equal((await handlePushRequest(req(), makeDeps({ claim: async () => null }).deps)).status, 503);
});

test('request byte limit is enforced before claiming any work', async () => {
  const { deps, calls } = makeDeps();
  assert.equal((await handlePushRequest(req('x'.repeat(513)), deps)).status, 413);
  assert.equal(calls.claim.length, 0);
});

test('FCM specific errors are found beyond the first detail', () => {
  const result = classifySend({ status: 404, body: { error: { details: [
    { '@type': 'type.googleapis.com/google.rpc.BadRequest' },
    { '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' },
  ] } } });
  assert.equal(result.outcome, 'REVOKE');
});
