import { readText, fetchJson, HttpLimitError } from '../_shared/http.mjs';
import { localDemoConfigured } from '../_shared/demo-stack.mjs';
const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function tokenClaims(bearer) {
 try { const part = bearer.slice(7).split('.')[1]; return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))); }
 catch { return {}; }
}
async function verified(secret, raw, signature) {
 if (!secret || !/^[a-f0-9]{64}$/i.test(signature ?? '')) return false;
 const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
 return crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g), s => parseInt(s, 16)), new TextEncoder().encode(raw));
}
function confirmation(entity) {
 if (!/^rfnd_[A-Za-z0-9]+$/.test(entity?.id ?? '') || !/^pay_[A-Za-z0-9]+$/.test(entity?.payment_id ?? '') ||
  !Number.isSafeInteger(entity.amount) || entity.amount < 1 || entity.currency !== 'INR' ||
  !['created', 'pending', 'processed', 'failed'].includes(entity.status)) throw new Error('Invalid provider confirmation');
 return { id: entity.id, payment: entity.payment_id, amount: entity.amount, currency: entity.currency,
  status: entity.status === 'created' ? 'pending' : entity.status };
}

export function createRefundDependencies(env, fetcher = fetch) {
 const base = (env.SUPABASE_URL ?? '').replace(/\/$/, '');
 const service = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
 const call = async (url, headers, body) => {
  const { response, data } = await fetchJson(url, { method: body === undefined ? 'GET' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }, { fetcher });
  if (!response.ok) { const error = new Error('Refund service unavailable'); error.code = data?.code; throw error; }
  return data;
 };
 const rpc = (name, body) => call(`${base}/rest/v1/rpc/${name}`, service, body);
 const provider = { Authorization: `Basic ${btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`)}` };
 return { enabled: env.PAYMENT_REFUNDS_ENABLED === 'true', keyId: env.RAZORPAY_KEY_ID, configured: Boolean(env.RAZORPAY_KEY_SECRET), webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
  demoConfigured: localDemoConfigured(env),
  demoActor: actor => rpc('revenex_demo_edge_actor', { p_actor: actor }),
  auth: bearer => call(`${base}/auth/v1/user`, { apikey: env.SUPABASE_ANON_KEY, Authorization: bearer }),
  recoveryAccess: (actor, claims) => rpc('principal_recovery_actor_allowed', {
   p_actor: actor, p_aal: claims.aal ?? null, p_verified: String(Math.max(0, ...(Array.isArray(claims.amr) ? claims.amr : []).filter(entry => ['totp', 'mfa/totp'].includes(entry?.method) && Number.isSafeInteger(entry.timestamp)).map(entry => entry.timestamp))),
  }),
  quota: actor => rpc('reserve_account_request', { p_actor_id: actor }),
  claim: (id, actor, aal) => rpc('claim_fee_refund', { p_refund_id: id, p_actor_id: actor, p_aal: aal }),
  lookup: (id, actor, aal) => rpc('lookup_fee_refund', { p_refund_id: id, p_actor_id: actor, p_aal: aal }),
  // Every retry uses the same reference, body and provider idempotency key.
  create: row => call(`https://api.razorpay.com/v1/payments/${encodeURIComponent(row.payment_id)}/refund`,
   { ...provider, 'X-Refund-Idempotency': row.id },
   { amount: row.amount, speed: 'normal', receipt: row.id, notes: { erp_refund_id: row.id } }),
  get: id => call(`https://api.razorpay.com/v1/refunds/${encodeURIComponent(id)}`, provider),
  record: (id, value) => rpc('record_fee_refund', { p_refund_id: id, p_provider_id: value.id, p_payment_id: value.payment, p_amount: value.amount, p_currency: value.currency, p_status: value.status }),
 };
}

export async function handleRefundRequest(request, deps) {
 if (request.method !== 'POST') return json(405, { error: 'POST required' });
 if (!deps.enabled || !/^rzp_test_[A-Za-z0-9]+$/.test(deps.keyId ?? '') || !deps.configured) return json(503, { error: 'TEST refund service is not configured' });
 try {
  const webhook = new URL(request.url).pathname.endsWith('/webhook');
  const raw = await readText(request.body, webhook ? 65536 : 1024);
  if (webhook) {
   if (!await verified(deps.webhookSecret, raw, request.headers.get('x-razorpay-signature'))) return json(401, { error: 'Invalid webhook signature' });
   const event = JSON.parse(raw);
   if (!['refund.created', 'refund.processed', 'refund.failed'].includes(event.event)) return json(200, { ignored: true });
   const entity = event.payload?.refund?.entity;
   if (!/^rfnd_[A-Za-z0-9]+$/.test(entity?.id ?? '')) return json(400, { error: 'Invalid refund event' });
   const provider = await deps.get(entity.id);
   const reference = provider?.notes?.erp_refund_id;
   if (!uuid(reference) || provider.id !== entity.id) return json(409, { error: 'Refund requires reconciliation' });
   const result = await deps.record(reference, confirmation(provider));
   return json(200, { reference, status: result.status });
  }
  const bearer = request.headers.get('authorization');
  if (!bearer?.startsWith('Bearer ')) return json(401, { error: 'School sign-in required' });
  let user;
  try { user = await deps.auth(bearer); } catch { return json(401, { error: 'School session expired' }); }
  if (!user?.id) return json(401, { error: 'School session expired' });
  const claims = tokenClaims(bearer);
  const demo = claims.aal === 'aal1' && deps.demoConfigured === true && await deps.demoActor(user.id) === true;
  const aal = demo ? 'demo_password' : claims.aal;
  if (aal !== 'aal2' && !demo) return json(403, { error: 'Two-step verification required' });
  if (!demo && await deps.recoveryAccess(user.id, claims) !== true) return json(403, { error: 'Sign in again with a verified authenticator' });
  const body = JSON.parse(raw);
  if (!body || !['execute', 'status'].includes(body.action) || !uuid(body.reference) || Object.keys(body).some(key => !['action', 'reference'].includes(key))) return json(400, { error: 'Invalid refund request' });
  if (await deps.quota(user.id) !== true) return json(429, { error: 'Account request limit reached' });
  const action = body.action === 'status' ? deps.lookup : deps.claim;
  const row = await action(body.reference, user.id, aal);
  if (!row || row.key_id !== deps.keyId) return json(409, { error: 'Refund key or state requires reconciliation' });
  if (['PROCESSED', 'FAILED'].includes(row.status)) return json(200, { reference: row.id, status: row.status });
  if (body.action === 'status' && !row.provider_refund_id) return json(200, { reference: row.id, status: row.status });
  const provider = row.provider_refund_id ? await deps.get(row.provider_refund_id) : await deps.create(row);
  const value = confirmation(provider);
  if (value.payment !== row.payment_id || value.amount !== row.amount || (row.provider_refund_id && value.id !== row.provider_refund_id)) return json(409, { error: 'Provider refund mismatch' });
  const result = await deps.record(row.id, value);
  return json(200, { reference: row.id, status: result.status });
 } catch (error) {
  if (error instanceof HttpLimitError) return json(error.status, { error: error.message });
  if (error instanceof SyntaxError) return json(400, { error: 'Invalid JSON' });
  if (error?.code === '42501') return json(403, { error: 'Refund access denied' });
  if (['23514', '23505'].includes(error?.code)) return json(409, { error: 'Refund state requires reconciliation' });
  return json(503, { error: 'Refund outcome is unconfirmed. Retry with the same reference; no refund success was assumed.' });
 }
}
