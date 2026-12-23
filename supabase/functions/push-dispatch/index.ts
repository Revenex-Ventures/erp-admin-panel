// Deno host for the portable FCM push dispatcher (core.mjs).
// Deploy with JWT verification off; the scheduler authenticates with PUSH_DISPATCH_TOKEN.
//   supabase functions deploy push-dispatch --no-verify-jwt
// Secrets: PUSH_DISPATCH_ENABLED=true, PUSH_DISPATCH_TOKEN, FCM_SERVICE_ACCOUNT (the Firebase
// service-account JSON), optional FCM_PROJECT_ID. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
// are injected by Supabase. The service account key never leaves the function environment.
import { buildFcmMessage, createPushDependencies, handlePushRequest } from './core.mjs';
import { fetchJson } from '../_shared/http.mjs';
import { readFcmAccount } from './config.mjs';

const encoder = new TextEncoder();
let cachedToken = { value: '', expiresAt: 0 };
type ServiceAccount = { client_email: string; private_key: string; project_id: string };

function base64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToBuffer(pem: string) {
  const body = String(pem).replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function accessToken(account: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken.value && cachedToken.expiresAt > now + 60) return cachedToken.value;
  const header = base64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64Url(encoder.encode(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToBuffer(account.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(`${header}.${claims}`)));
  const { response: res, data: body } = await fetchJson('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${base64Url(signature)}`,
    }),
  }, { timeoutMs: 4000, maxBytes: 65536 });
  if (!res.ok) throw new Error(`google token ${res.status}`);
  if (typeof body?.access_token !== 'string' || !body.access_token) throw new Error('Invalid Google token response');
  cachedToken = { value: body.access_token, expiresAt: now + Number(body.expires_in ?? 3600) };
  return cachedToken.value;
}

async function sendPush(account: ServiceAccount, projectId: string, message: ReturnType<typeof buildFcmMessage>) {
  const token = await accessToken(account);
  const { response: res, data: body } = await fetchJson(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  }, { timeoutMs: 4000, maxBytes: 65536 });
  return { status: res.status, body, retryAfter: res.headers.get('retry-after') };
}

Deno.serve((req) => {
  const env = Deno.env.toObject();
  const account: ServiceAccount | null = readFcmAccount(env);
  const projectId = env.FCM_PROJECT_ID || account?.project_id || '';
  const send = account && projectId
    ? (message: ReturnType<typeof buildFcmMessage>) => sendPush(account, projectId, message)
    : async () => ({ status: 503, body: null });
  return handlePushRequest(req, createPushDependencies({ ...env,
    PUSH_DISPATCH_ENABLED: account && projectId ? env.PUSH_DISPATCH_ENABLED : 'false',
  }, send));
});
