// Portable handler for the FCM push dispatcher. Hosted by Deno (index.ts) and exercised by
// node --test (core.test.mjs).
//
// Flow: authenticate the scheduler -> claim_push_deliveries (service role, SKIP LOCKED) ->
// send each due row through FCM HTTP v1 -> complete_push_delivery with the outcome. A token
// that FCM reports as unregistered is revoked immediately so it is never retried.
// The caller must present PUSH_DISPATCH_TOKEN; the database and FCM are only reachable with
// server secrets. Device tokens never appear in responses or logs.
import { fetchJson, readText, HttpLimitError } from '../_shared/http.mjs';
const UNAUTHORIZED = 'Unauthorized';
const UNAVAILABLE = 'Push dispatch is unavailable right now.';
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

function clip(value, max) {
  const text = typeof value === 'string' ? value : '';
  return text.length > max ? text.slice(0, max) : text;
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' },
  });
}

export function buildFcmMessage(delivery) {
  return {
    token: delivery.token,
    notification: {
      title: 'Revenex',
      body: 'You have a new school notification.',
    },
    data: {
      category: clip(delivery.category, 60),
      notification_id: String(delivery.notification_id ?? ''),
    },
    android: { priority: 'HIGH' },
    webpush: { headers: { Urgency: 'high' } },
  };
}

export function classifySend(result) {
  const status = Number(result?.status ?? 0);
  if (status >= 200 && status < 300) return { outcome: 'SENT', providerId: result?.body?.name ?? null };
  const detail = result?.body?.error?.details?.find((entry) =>
    entry['@type'] === 'type.googleapis.com/google.firebase.fcm.v1.FcmError');
  const reason = detail?.errorCode;
  if (reason === 'UNREGISTERED' || reason === 'SENDER_ID_MISMATCH') {
    return { outcome: 'REVOKE', error: reason };
  }
  if (status === 429) {
    const after = Number(result?.retryAfter);
    return { outcome: 'RETRY', error: 'FCM_429', retryAfter: Number.isFinite(after) && after > 0 ? after : 60 };
  }
  if (status >= 500) return { outcome: 'RETRY', error: `FCM_${status}`, retryAfter: 60 };
  return { outcome: 'FAILED', error: `FCM_${status || 'UNKNOWN'}` };
}

/** @param {Record<string, string | undefined>} env
 * @param {((message: ReturnType<typeof buildFcmMessage>) => Promise<{status: number, body: unknown, retryAfter?: string | null}>) | null} send */
export function createPushDependencies(env, send = null) {
  const base = (env.SUPABASE_URL ?? '').replace(/\/$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const rpc = async (name, body) => {
    const { response, data } = await fetchJson(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!response.ok) throw new Error('Queue request failed');
    return data;
  };
  return {
    enabled: env.PUSH_DISPATCH_ENABLED === 'true',
    dispatchToken: env.PUSH_DISPATCH_TOKEN ?? '',
    now: () => Date.now(),
    claim: (limit) => rpc('claim_push_deliveries', { p_limit: limit }),
    complete: (id, status, providerId, error, retryAfter, attempt) =>
      rpc('complete_push_delivery_attempt', { p_id: id, p_attempt: attempt, p_status: status, p_provider_id: providerId, p_error: error, p_retry_after: retryAfter }),
    revoke: (token, reason) => rpc('revoke_push_device', { p_token: token, p_reason: reason }),
    send,
  };
}

async function readLimit(request) {
  const text = await readText(request.body, 512);
  if (!text.trim()) return DEFAULT_LIMIT;
  let body;
  try { body = JSON.parse(text); } catch { return DEFAULT_LIMIT; }
  const n = Number(body?.limit);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

export async function handlePushRequest(request, deps) {
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!deps.enabled) return json(503, { error: UNAVAILABLE });
  if (!deps.dispatchToken || !constantTimeEqual(request.headers.get('x-push-dispatch-token') ?? '', deps.dispatchToken)) {
    return json(401, { error: UNAUTHORIZED });
  }

  let limit;
  try { limit = await readLimit(request); }
  catch (error) { return json(error instanceof HttpLimitError ? error.status : 400, { error: 'Invalid dispatch request' }); }
  let claimed;
  try {
    claimed = await deps.claim(limit);
  } catch {
    return json(503, { error: UNAVAILABLE });
  }
  if (!Array.isArray(claimed)) return json(503, { error: UNAVAILABLE });
  const deliveries = claimed;
  const summary = { claimed: deliveries.length, sent: 0, retried: 0, failed: 0, revoked: 0 };
  let persistenceErrors = 0;
  const complete = async (delivery, ...args) => {
    try {
      if (await deps.complete(delivery.delivery_id, ...args, delivery.attempt) !== true) persistenceErrors += 1;
    } catch { persistenceErrors += 1; }
  };

  const processDelivery = async (delivery) => {
    if (!delivery?.token) {
      await complete(delivery, 'SKIPPED', null, 'NO_TOKEN', null);
      summary.failed += 1;
      return;
    }
    let result;
    try {
      result = await deps.send(buildFcmMessage(delivery));
    } catch {
      await complete(delivery, 'FAILED', null, 'TRANSPORT', 60);
      summary.retried += 1;
      return;
    }
    const verdict = classifySend(result);
    if (verdict.outcome === 'SENT') {
      await complete(delivery, 'SENT', verdict.providerId, null, null);
      summary.sent += 1;
    } else if (verdict.outcome === 'REVOKE') {
      try { await deps.revoke(delivery.token, 'FCM_' + verdict.error); }
      catch { persistenceErrors += 1; }
      await complete(delivery, 'FAILED', null, 'TOKEN_INVALID', null);
      summary.revoked += 1;
    } else if (verdict.outcome === 'RETRY') {
      await complete(delivery, 'FAILED', null, verdict.error, verdict.retryAfter);
      summary.retried += 1;
    } else {
      await complete(delivery, 'FAILED', null, verdict.error, null);
      summary.failed += 1;
    }
  };
  // Five bounded transports at a time keep a full batch within its lease and
  // avoid a large unbounded burst against FCM and PostgREST.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(5, deliveries.length) }, async () => {
    while (next < deliveries.length) {
      const delivery = deliveries[next++];
      await processDelivery(delivery);
    }
  }));
  return persistenceErrors
    ? json(503, { ...summary, persistence_errors: persistenceErrors, error: 'Delivery state could not be confirmed.' })
    : json(200, summary);
}
