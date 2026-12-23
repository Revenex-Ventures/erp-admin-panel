// node --test supabase/functions/login-id/core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLoginDependencies, handleLoginRequest, MIN_RESPONSE_MS } from './core.mjs';

const USER = '00000000-0000-0000-0000-000000000002';
function makeDeps(over = {}) {
  let clock = 0;
  const calls = { resolve: [], grant: [], slept: [] };
  const deps = {
    enabled: true,
    allowedOrigins: ['https://admin.example'],
    now: () => clock,
    sleep: async (ms) => { calls.slept.push(ms); clock += ms; },
    resolve: async (c, i, k) => { calls.resolve.push([c, i, k]); clock += 20; return { status: 'ok', user_id: USER, email: 'teacher@school.test' }; },
    passwordGrant: async (e, p) => { calls.grant.push([e, p]); clock += 100;
      return p === 'right' ? { status: 200, body: { access_token: 'at', refresh_token: 'rt', expires_in: 3600, expires_at: 1, token_type: 'bearer', user: { id: USER, email: 'teacher@school.test' } } }
        : { status: 400, body: { error: 'invalid_grant' } }; },
    ...over,
  };
  return { deps, calls };
}
const req = (body, init = {}) => new Request('https://fn.test/login-id', {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'content-type': 'application/json', origin: 'https://admin.example', 'x-forwarded-for': '203.0.113.9, 10.0.0.1', ...(init.headers ?? {}) }, ...init,
});
const good = { school_code: 'RVX01', login_id: 'T-1001', password: 'right' };

test('correct School Code, ID and password returns a session without the email', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleLoginRequest(req(good), deps);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.access_token, 'at');
  assert.equal(body.refresh_token, 'rt');
  assert.ok(!JSON.stringify(body).includes('teacher@school.test'));
  assert.deepEqual(calls.resolve[0], ['RVX01', 'T-1001', '203.0.113.9']);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://admin.example');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('wrong password and unknown ID give the same status and message', async () => {
  const a = await handleLoginRequest(req({ ...good, password: 'wrong' }), makeDeps().deps);
  const { deps } = makeDeps({ resolve: async () => ({ status: 'not_found' }) });
  const b = await handleLoginRequest(req(good), deps);
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.deepEqual(await a.json(), await b.json());
});

test('every refusal is padded to the same minimum duration', async () => {
  for (const over of [{}, { resolve: async () => ({ status: 'not_found' }) }]) {
    const { deps } = makeDeps(over);
    const start = deps.now();
    await handleLoginRequest(req({ ...good, password: 'wrong' }), deps);
    assert.ok(deps.now() - start >= MIN_RESPONSE_MS);
  }
});

test('unknown account never reaches the password grant', async () => {
  const { deps, calls } = makeDeps({ resolve: async () => ({ status: 'not_found' }) });
  await handleLoginRequest(req(good), deps);
  assert.equal(calls.grant.length, 0);
});

test('rate-limited lookups return 429 and skip the password grant', async () => {
  const { deps, calls } = makeDeps({ resolve: async () => ({ status: 'limited' }) });
  const res = await handleLoginRequest(req(good), deps);
  assert.equal(res.status, 429);
  assert.equal(calls.grant.length, 0);
});

test('GoTrue rate limit maps to 429; GoTrue outage maps to 503', async () => {
  const r429 = await handleLoginRequest(req(good), makeDeps({ passwordGrant: async () => ({ status: 429, body: null }) }).deps);
  const r500 = await handleLoginRequest(req(good), makeDeps({ passwordGrant: async () => ({ status: 500, body: null }) }).deps);
  assert.equal(r429.status, 429); assert.equal(r500.status, 503);
});

test('a session for a different user than the resolved one is refused', async () => {
  const { deps } = makeDeps({ passwordGrant: async () => ({ status: 200, body: { access_token: 'x', user: { id: 'someone-else' } } }) });
  assert.equal((await handleLoginRequest(req(good), deps)).status, 503);
});

test('resolver failure returns 503 and does not leak details', async () => {
  const { deps } = makeDeps({ resolve: async () => { throw new Error('db down: secret detail'); } });
  const res = await handleLoginRequest(req(good), deps);
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes('secret'));
});

test('malformed input is refused with the generic message, without lookups', async () => {
  for (const body of ['not json', '{}', { ...good, password: '' }, { ...good, login_id: 'x'.repeat(33) },
    { ...good, school_code: 5 }, 'x'.repeat(3000)]) {
    const { deps, calls } = makeDeps();
    const res = await handleLoginRequest(req(body), deps);
    assert.equal(res.status, 401);
    assert.equal(calls.resolve.length, 0);
  }
});

test('disabled function returns 503; GET returns 405', async () => {
  assert.equal((await handleLoginRequest(req(good), makeDeps({ enabled: false }).deps)).status, 503);
  assert.equal((await handleLoginRequest(new Request('https://fn.test/login-id'), makeDeps().deps)).status, 405);
});

test('CORS headers are sent only to allowed origins', async () => {
  const res = await handleLoginRequest(req(good, { headers: { origin: 'https://evil.example' } }), makeDeps().deps);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  const pre = await handleLoginRequest(new Request('https://fn.test/login-id', { method: 'OPTIONS', headers: { origin: 'https://admin.example' } }), makeDeps().deps);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://admin.example');
});

test('oversized streaming request is cancelled before lookup and retains generic refusal', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(3000).fill(120)); },
    cancel() { cancelled = true; },
  });
  const { deps, calls } = makeDeps();
  const response = await handleLoginRequest(new Request('https://fn.test/login-id', { method: 'POST', body: stream, duplex: 'half' }), deps);
  assert.equal(response.status, 401);
  assert.equal(cancelled, true);
  assert.equal(calls.resolve.length, 0);
  const ordinary = await handleLoginRequest(req('{}'), makeDeps().deps);
  assert.deepEqual(await response.json(), await ordinary.json());
});

test('invalid UTF-8 and multibyte oversized inputs cannot reach lookup', async () => {
  for (const bytes of [new Uint8Array([0xc3, 0x28]), new TextEncoder().encode(JSON.stringify({ ...good, password: '界'.repeat(800) }))]) {
    const { deps, calls } = makeDeps();
    const response = await handleLoginRequest(new Request('https://fn.test/login-id', { method: 'POST', body: bytes }), deps);
    assert.equal(response.status, 401);
    assert.equal(calls.resolve.length, 0);
  }
});

test('resolver and Auth transport cap oversized upstream responses', async () => {
  const deps = createLoginDependencies({ SUPABASE_URL: 'https://backend.example.test' }, async () => new Response('x'.repeat(70000)));
  await assert.rejects(deps.resolve('SCHOOL', 'ID', 'client'), /Upstream service unavailable/);
  await assert.rejects(deps.passwordGrant('synthetic@example.invalid', 'synthetic-only'), /Upstream service unavailable/);
});
