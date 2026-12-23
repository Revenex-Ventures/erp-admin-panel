import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { buildEmail, handleEmailRequest, createEmailDependencies } from './core.mjs';

const secret = Buffer.alloc(32, 7).toString('base64');
const now = 1800000000000;
const config = { from: 'School <school@example.test>', supabaseUrl: 'https://project.example.test',
 defaultRedirect: 'http://localhost:5173/auth/callback',
 allowedRedirects: ['http://localhost:5173/auth/callback', 'revenex://auth/reset-password', 'https://portal.example.test/auth/account'] };
const event = () => ({ user: { email: 'parent@example.test' }, email_data: {
 email_action_type: 'recovery', token_hash: 'hash_123456789012345678901234567890', redirect_to: config.defaultRedirect } });
function request(value = event(), { timestamp = now / 1000, id = 'msg_test', signature } = {}) {
 const raw = JSON.stringify(value);
 const mac = createHmac('sha256', Buffer.from(secret, 'base64')).update(`${id}.${timestamp}.${raw}`).digest('base64');
 return new Request('https://fn.test/auth-email', { method: 'POST', body: raw, headers: {
  'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': signature ?? `v1,${mac}` } });
}
function fixture(over = {}) {
 const sent = [];
 return { sent, deps: { enabled: true, secret: `v1,whsec_${secret}`, config, now: () => now,
  send: async (...args) => { sent.push(args); return 'email-id'; }, ...over } };
}

test('signed Auth hook delivers recovery without exposing token or recipient in response', async () => {
 const { deps, sent } = fixture();
 const response = await handleEmailRequest(request(), deps);
 assert.equal(response.status, 200); assert.deepEqual(await response.json(), {});
 assert.equal(sent.length, 1); assert.equal(sent[0][1], 'msg_test');
 const link = new URL(sent[0][0].text.split('\n').find((line) => line.startsWith('https://')));
 assert.equal(link.origin, config.supabaseUrl); assert.equal(link.searchParams.get('type'), 'recovery');
 assert.equal(link.searchParams.get('redirect_to'), config.defaultRedirect);
});
test('invalid signatures and expired/future deliveries never reach provider', async () => {
 for (const opts of [{ signature: 'v1,bad' }, { timestamp: now / 1000 - 301 }, { timestamp: now / 1000 + 301 }]) {
  const { deps, sent } = fixture(); assert.equal((await handleEmailRequest(request(event(), opts), deps)).status, 401); assert.equal(sent.length, 0);
 }
});
test('body tampering fails signature verification', async () => {
 const signed = request(); const forged = new Request(signed.url, { method: 'POST', headers: signed.headers, body: JSON.stringify({ ...event(), user: { email: 'attacker@example.test' } }) });
 assert.equal((await handleEmailRequest(forged, fixture().deps)).status, 401);
});
test('only exact configured callbacks and supported actions are accepted', async () => {
 for (const redirect of ['https://evil.test', 'http://localhost:5173/auth/callback.evil', 'http://localhost:5173/auth/callback#token', '//evil.test']) {
  const value = event(); value.email_data.redirect_to = redirect;
  assert.equal((await handleEmailRequest(request(value), fixture().deps)).status, 400);
 }
 for (const type of ['email_change', 'constructor', 'invalid']) {
  const value = event(); value.email_data.email_action_type = type;
  assert.equal((await handleEmailRequest(request(value), fixture().deps)).status, 400);
 }
});
test('Android callback and invitation types use the same Auth token lifecycle', () => {
 const value = event(); value.email_data.redirect_to = config.allowedRedirects[1]; value.email_data.email_action_type = 'invite';
 assert.equal(buildEmail(value, config).subject, 'Your school account invitation');
});
test('configured browser links keep invite and recovery hashes in the fragment', () => {
 for (const type of ['invite', 'recovery']) {
  const value = event();
  value.email_data.redirect_to = 'https://portal.example.test/auth/account';
  value.email_data.email_action_type = type;
  const message = buildEmail(value, config);
  const link = new URL(message.text.split('\n').find((line) => line.startsWith('https://')));
  const fragment = new URLSearchParams(link.hash.slice(1));
  assert.equal(link.pathname, '/auth/account');
  assert.equal(link.search, '');
  assert.equal(fragment.get('type'), type);
  assert.equal(fragment.get('token_hash'), value.email_data.token_hash);
 }
});
test('branded cards retain the secure action and optional APK link in both formats', () => {
 for (const type of ['invite', 'recovery', 'signup', 'magiclink']) {
  const value = event(); value.email_data.email_action_type = type;
  const message = buildEmail(value, { ...config, apkDownloadUrl: 'https://downloads.example.test/revenex.apk' });
  assert.match(message.html, /role="presentation"/);
  assert.match(message.html, /Revenex Android APK/);
  assert.match(message.text, /https:\/\/downloads\.example\.test\/revenex\.apk/);
  const action = new URL(message.text.split('\n').find(line => line.startsWith('https://')));
  assert.equal(action.searchParams.get('type'), type);
  assert.ok(message.html.includes(action.href.replaceAll('&', '&amp;')));
 }
 assert.throws(() => buildEmail(event(), { ...config, apkDownloadUrl: 'javascript:alert(1)' }));
 assert.doesNotMatch(buildEmail(event(), config).html, /Download Revenex Android APK/);
});
test('provider failures are visible and sanitized', async () => {
 const { deps } = fixture({ send: async () => { throw new Error('secret token and provider response'); } });
 const response = await handleEmailRequest(request(), deps);
 assert.equal(response.status, 503); assert.ok(!(await response.text()).includes('secret'));
});
test('server adapter uses stable provider idempotency and never exposes API credentials', async () => {
 const env = { AUTH_EMAIL_ENABLED: 'true', AUTH_EMAIL_HOOK_SECRET: secret, RESEND_API_KEY: 'unit-test-only', RESEND_FROM_EMAIL: config.from };
 const calls = [];
 const deps = createEmailDependencies(env, async (url, options) => { calls.push({ url, options }); return Response.json({ id: 'accepted' }); });
 await deps.send({ text: 'synthetic' }, 'msg_test'); await deps.send({ text: 'synthetic' }, 'msg_test');
 assert.equal(calls[0].options.headers['Idempotency-Key'], calls[1].options.headers['Idempotency-Key']);
 assert.equal(calls[0].url, 'https://api.resend.com/emails');
});
test('disabled hook and oversized input fail without sending', async () => {
 assert.equal((await handleEmailRequest(request(), fixture({ enabled: false }).deps)).status, 503);
 const { deps, sent } = fixture();
 const oversized = request({ value: 'x'.repeat(33000) });
 assert.equal((await handleEmailRequest(oversized, deps)).status, 413); assert.equal(sent.length, 0);
});
