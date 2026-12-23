// Portable handler for School Code + Login ID sign-in (ADR-002). Hosted by Deno (index.ts) and
// exercised by node --test (core.test.mjs).
//
// Flow: validate input -> public.resolve_login_id (service role, rate limited, generic result)
// -> GoTrue password grant with the resolved email -> return the session to the caller.
// The resolved email is never returned unless the password was correct. Every refusal uses
// the same message, and every response is padded to a minimum duration so response time
// does not reveal whether a School Code + Login ID pair exists.
import { readText, fetchJson } from '../_shared/http.mjs';
const GENERIC = 'School Code, ID or password is incorrect.';
const LIMITED = 'Too many sign-in attempts. Try again later.';
const UNAVAILABLE = 'Sign-in is unavailable right now. Try again later.';
const MAX_BODY = 2048;
export const MIN_RESPONSE_MS = 700;

function corsHeaders(origin, allowed) {
 const h = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', Vary: 'Origin' };
 if (origin && allowed.includes(origin)) {
  h['Access-Control-Allow-Origin'] = origin;
  h['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info';
  h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
 }
 return h;
}

export function createLoginDependencies(env, fetcher = fetch) {
 const base = env.SUPABASE_URL;
 return {
  enabled: env.LOGIN_ID_ENABLED === 'true',
  allowedOrigins: (env.LOGIN_ID_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  async resolve(code, loginId, clientKey) {
   const { response: res, data } = await fetchJson(`${base}/rest/v1/rpc/resolve_login_id`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_school_code: code, p_login_id: loginId, p_client_key: clientKey }),
   }, { fetcher, timeoutMs: 10000, maxBytes: 4096 });
   if (!res.ok) throw new Error(`resolver ${res.status}`);
   return data;
  },
  async passwordGrant(email, password) {
   const { response: res, data: body } = await fetchJson(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
   }, { fetcher, timeoutMs: 10000, maxBytes: 65536 });
   return { status: res.status, body };
  },
 };
}

function clientKey(request) {
 const fwd = request.headers.get('x-forwarded-for') ?? '';
 return (fwd.split(',')[0] || request.headers.get('cf-connecting-ip') || 'unknown').trim().slice(0, 100);
}

async function readInput(request) {
 // Bound actual UTF-8 bytes while streaming, not only characters after allocation.
 const text = await readText(request.body, MAX_BODY);
 let body;
 try { body = JSON.parse(text); } catch { return null; }
 const { school_code: code, login_id: id, password } = body ?? {};
 if (typeof code !== 'string' || typeof id !== 'string' || typeof password !== 'string') return null;
 if (!code.trim() || !id.trim() || code.length > 12 || id.length > 32 || !password || password.length > 256) return null;
 return { code: code.trim(), id: id.trim(), password };
}

export async function handleLoginRequest(request, deps) {
 const started = deps.now();
 const headers = corsHeaders(request.headers.get('origin'), deps.allowedOrigins);
 const reply = async (status, body) => {
  const wait = MIN_RESPONSE_MS - (deps.now() - started);
  if (wait > 0) await deps.sleep(wait);
  return new Response(JSON.stringify(body), { status, headers });
 };
 if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
 if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
 if (!deps.enabled) return new Response(JSON.stringify({ error: UNAVAILABLE }), { status: 503, headers });

 let input;
 try { input = await readInput(request); }
 catch { return reply(401, { error: GENERIC }); }
 if (!input) return reply(401, { error: GENERIC });
 try {
  const r = await deps.resolve(input.code, input.id, clientKey(request));
  if (r?.status === 'limited') return reply(429, { error: LIMITED });
  if (r?.status !== 'ok' || typeof r.email !== 'string') return reply(401, { error: GENERIC });
  const grant = await deps.passwordGrant(r.email, input.password);
  if (grant.status === 200 && grant.body?.access_token && grant.body?.user?.id === r.user_id) {
   const s = grant.body;
   return reply(200, { access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in, expires_at: s.expires_at, token_type: s.token_type });
  }
  if (grant.status === 429) return reply(429, { error: LIMITED });
  if (grant.status === 400 || grant.status === 401 || grant.status === 422) return reply(401, { error: GENERIC });
  return reply(503, { error: UNAVAILABLE });
 } catch {
  // No input, email or provider body is logged.
  return reply(503, { error: UNAVAILABLE });
 }
}
