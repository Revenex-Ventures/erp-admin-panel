import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handleRefundRequest, createRefundDependencies } from './core.mjs';
const reference = '10000000-0000-0000-0000-000000000001';
const jwt = aal => `Bearer e30.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.signature`;
const row = { id: reference, key_id: 'rzp_test_unit', payment_id: 'pay_Test', amount: 10000, status: 'SUBMITTING', provider_refund_id: null };
const provider = { id: 'rfnd_Test', payment_id: 'pay_Test', amount: 10000, currency: 'INR', status: 'processed', notes: { erp_refund_id: reference } };
function fixture(over = {}) {
 const calls = [];
 return { calls, deps: { enabled: true, configured: true, keyId: 'rzp_test_unit', webhookSecret: 'test-webhook', auth: async () => ({ id: 'trusted-actor' }),
  recoveryAccess: async () => true, quota: async () => true, claim: async (...args) => { calls.push(['claim', ...args]); return row; },
  create: async value => { calls.push(['create', value]); return provider; }, get: async () => provider,
  record: async (...args) => { calls.push(['record', ...args]); return { status: 'PROCESSED' }; }, ...over } };
}
const request = (body = { action: 'execute', reference }, aal = 'aal2', path = '') => new Request('https://fn.test/payment-refunds' + path, { method: 'POST', headers: { Authorization: jwt(aal) }, body: JSON.stringify(body) });
test('allows password-only aal1 caller while rejecting unauthenticated caller', async () => {
 const ok = fixture();
 assert.equal((await handleRefundRequest(request(undefined, 'aal1'), ok.deps)).status, 200);
 assert.equal(ok.calls.length, 3);
 const unauth = fixture({ auth: async () => null });
 assert.equal((await handleRefundRequest(request(undefined, 'aal1'), unauth.deps)).status, 401);
 assert.equal(unauth.calls.length, 0);
});
test('refund provider and ledger use the stored amount and original actor context', async () => {
 const { deps, calls } = fixture(); const response = await handleRefundRequest(request(), deps);
 assert.equal(response.status, 200); assert.deepEqual(calls[0], ['claim', reference, 'trusted-actor', 'aal2']);
 assert.equal(calls[1][1].amount, 10000); assert.equal(calls[2][0], 'record');
});
test('client amount, actor, recipient and school overrides are rejected', async () => {
 for (const extra of [{ amount: 1 }, { actor_id: 'other' }, { school_id: 'other' }, { payment_id: 'pay_Other' }]) {
  const { deps, calls } = fixture(); assert.equal((await handleRefundRequest(request({ action: 'execute', reference, ...extra }), deps)).status, 400); assert.equal(calls.length, 0);
 }
});
test('live keys and disabled handlers fail closed', async () => {
 for (const over of [{ enabled: false }, { keyId: 'rzp_live_unit' }, { configured: false }]) assert.equal((await handleRefundRequest(request(), fixture(over).deps)).status, 503);
});
test('mismatched provider result never reaches ledger', async () => {
 const { deps, calls } = fixture({ create: async () => ({ ...provider, amount: 1 }) });
 assert.equal((await handleRefundRequest(request(), deps)).status, 409); assert.ok(!calls.some(c => c[0] === 'record'));
});
test('network uncertainty preserves reference and never pretends to succeed', async () => {
 const { deps } = fixture({ create: async () => { throw new Error('provider secret'); } });
 const response = await handleRefundRequest(request(), deps); assert.equal(response.status, 503); assert.ok(!(await response.text()).includes('secret'));
});
test('provider already bound uses GET; processed rows are not submitted again', async () => {
 for (const status of ['PENDING', 'PROCESSED']) {
  const { deps, calls } = fixture({ claim: async () => ({ ...row, status, provider_refund_id: 'rfnd_Test' }) });
  assert.equal((await handleRefundRequest(request(), deps)).status, 200); assert.ok(!calls.some(c => c[0] === 'create'));
 }
});
test('reading an approved refund does not claim it or submit it to the provider', async () => {
 const { deps, calls } = fixture({ lookup: async () => ({ ...row, status: 'APPROVED' }) });
 const response = await handleRefundRequest(request({ action: 'status', reference }), deps);
 assert.equal(response.status, 200);
 assert.equal((await response.json()).status, 'APPROVED');
 assert.deepEqual(calls, []);
});
test('provider retry uses the exact same idempotency key and JSON body', async () => {
 const calls = [];
 const deps = createRefundDependencies({ SUPABASE_URL: 'https://unit.test', RAZORPAY_KEY_ID: 'rzp_test_unit', RAZORPAY_KEY_SECRET: 'unit-only' }, async (url, options) => { calls.push({ url, options }); return Response.json(provider); });
 await deps.create(row); await deps.create(row);
 assert.equal(calls[0].options.headers['X-Refund-Idempotency'], reference);
 assert.equal(calls[0].options.body, calls[1].options.body);
 assert.equal(calls[0].url, 'https://api.razorpay.com/v1/payments/pay_Test/refund');
});
test('forged refund webhook is rejected before provider lookup', async () => {
 const { deps, calls } = fixture(); assert.equal((await handleRefundRequest(request({}, 'aal1', '/webhook'), deps)).status, 401); assert.equal(calls.length, 0);
});
test('signed refund webhook fetches the provider before recording its status', async () => {
 const value = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_Test' } } } };
 const req = request(value, 'aal1', '/webhook');
 req.headers.set('x-razorpay-signature', createHmac('sha256', 'test-webhook').update(JSON.stringify(value)).digest('hex'));
 const { deps, calls } = fixture(); assert.equal((await handleRefundRequest(req, deps)).status, 200); assert.equal(calls[0][0], 'record');
});

function signedWebhook(value, mutate) {
  const raw = JSON.stringify(value);
  return new Request('https://fn.test/payment-refunds/webhook', {
    method: 'POST',
    headers: { 'x-razorpay-signature': createHmac('sha256', 'test-webhook').update(raw).digest('hex') },
    body: mutate ? JSON.stringify(mutate) : raw,
  });
}

test('tampered signed webhook body is rejected before provider lookup', async () => {
  const value = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_Test' } } } };
  const { deps, calls } = fixture();
  const req = signedWebhook(value, { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_Other' } } } });
  assert.equal((await handleRefundRequest(req, deps)).status, 401);
  assert.deepEqual(calls, []);
});

test('replayed signed webhook records provider state without creating or refunding again', async () => {
  const value = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_Test' } } } };
  const { deps, calls } = fixture();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await handleRefundRequest(signedWebhook(value), deps);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'PROCESSED');
  }
  assert.ok(!calls.some(c => c[0] === 'create'));
  assert.deepEqual(calls.filter(c => c[0] === 'record').map(c => c[1]), [reference, reference]);
});

test('webhook refuses provider results that do not match the stored refund', async () => {
  const value = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_Test' } } } };
  for (const over of [
    { get: async () => ({ ...provider, notes: { erp_refund_id: 'not-a-uuid' } }) },
    { get: async () => ({ ...provider, id: 'rfnd_Other' }) },
  ]) {
    const { deps, calls } = fixture(over);
    assert.equal((await handleRefundRequest(signedWebhook(value), deps)).status, 409);
    assert.ok(!calls.some(c => c[0] === 'record'));
  }
});

test('signed but unrelated events are ignored without recording', async () => {
  const value = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_Other' } } } };
  const { deps, calls } = fixture();
  const response = await handleRefundRequest(signedWebhook(value), deps);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ignored, true);
  assert.deepEqual(calls, []);
});

test('refund execute and status work without legacy Principal MFA recovery gate', async () => {
 const { deps, calls } = fixture({
  recoveryAccess: async () => false,
  lookup: async (...args) => { calls.push(['lookup', ...args]); return row; },
 });
 for (const action of ['execute', 'status']) {
  const result = await handleRefundRequest(request({ action, reference }, 'aal1'), deps);
  assert.equal(result.status, 200);
 }
 assert.ok(calls.length > 0);
});
