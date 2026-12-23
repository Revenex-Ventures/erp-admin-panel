import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleCors } from './cors.mjs';
const origin = 'http://localhost:5173';
test('Supabase browser preflight succeeds without running a privileged action', async () => {
 let invoked = false;
 const request = new Request('https://fn.test', { method: 'OPTIONS', headers: { Origin: origin,
  'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info' } });
 const response = await handleCors(request, origin, async () => { invoked = true; return new Response(); });
 assert.equal(response.status, 204); assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin); assert.equal(invoked, false);
});
test('unknown origins cannot execute an action and prefix lookalikes are rejected', async () => {
 for (const value of ['https://evil.test', origin + '.evil.test', 'null']) {
  let invoked = false;
  const response = await handleCors(new Request('https://fn.test', { method: 'POST', headers: { Origin: value } }), origin, async () => { invoked = true; return new Response(); });
  assert.equal(response.status, 403); assert.equal(invoked, false); assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
 }
});
test('Auth errors remain readable by an allowed browser without changing status', async () => {
 const response = await handleCors(new Request('https://fn.test', { method: 'POST', headers: { Origin: origin } }), origin, async () => Response.json({ message: 'Sign in' }, { status: 401 }));
 assert.equal(response.status, 401); assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin); assert.equal(response.headers.get('Vary'), 'Origin');
});
test('native callers still reach the authenticated handler without CORS headers', async () => {
 const response = await handleCors(new Request('https://fn.test', { method: 'POST' }), '', async () => Response.json({ error: 'Not authorized' }, { status: 403 }));
 assert.equal(response.status, 403); assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});
