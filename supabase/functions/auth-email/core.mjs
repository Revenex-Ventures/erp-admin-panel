// Supabase Send Email Hook -> Resend. Auth owns token lifecycle/rate limits;
// this function never creates tokens, grants roles or logs email/link contents.
import { readText, fetchJson, HttpLimitError } from '../_shared/http.mjs';

const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const encoder = new TextEncoder();
const TYPES = { invite: 'Your school account invitation', recovery: 'Reset your school account password',
 signup: 'Confirm your school account', magiclink: 'Sign in to your school account' };
const COPY = {
 invite: { heading: 'Welcome to Revenex', action: 'Set up your account', description: 'Your school has invited you to Revenex ERP. Set your password to activate your account.' },
 recovery: { heading: 'Reset your password', action: 'Reset password', description: 'We received a request to reset your Revenex password. Use the button below to choose a new one.' },
 signup: { heading: 'Confirm your account', action: 'Confirm email', description: 'Confirm your email address to continue setting up your Revenex school account.' },
 magiclink: { heading: 'Sign in to Revenex', action: 'Sign in', description: 'Use the secure link below to sign in to your school account.' },
};
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function downloadUrl(value) {
 if (!value) return null;
 const url = new URL(value);
 if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('Unsafe download URL');
 return url.href;
}

function emailCard(copy, link, apk) {
 const safeLink = escapeHtml(link);
 return `<!doctype html><html lang="en"><body style="margin:0;padding:0;background-color:#edf0f5;font-family:Arial,Helvetica,sans-serif;color:#172842;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(copy.description)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#edf0f5;"><tr><td align="center" style="padding:40px 14px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #d9e0e9;border-radius:18px;overflow:hidden;">
<tr><td style="background-color:#15243d;padding:27px 32px 24px;border-bottom:4px solid #c39a48;">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:42px;height:42px;background-color:#c39a48;border-radius:10px;text-align:center;font-size:25px;font-weight:bold;color:#15243d;">R</td>
<td style="padding-left:12px;"><div style="font-size:23px;line-height:1.1;font-weight:bold;letter-spacing:2px;color:#ffffff;">REVENEX</div><div style="font-size:12px;line-height:1.5;color:#c9d6e8;">School ERP</div></td></tr></table>
</td></tr>
<tr><td style="padding:32px 32px 26px;">
<div style="font-size:11px;letter-spacing:1.5px;font-weight:bold;color:#846421;margin-bottom:12px;">ACCOUNT SERVICES</div>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.25;letter-spacing:-0.6px;color:#15243d;">${escapeHtml(copy.heading)}</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:1.65;color:#455770;">${escapeHtml(copy.description)}</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="background-color:#204e83;border-radius:9px;box-shadow:0 3px 8px #d5ddea;"><a href="${safeLink}" style="display:inline-block;padding:16px 25px;color:#ffffff;font-weight:bold;text-decoration:none;font-size:16px;">${escapeHtml(copy.action)} &nbsp;›</a></td></tr></table>
${apk ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:26px;background-color:#f1f5fa;border:1px solid #dce5f0;border-radius:10px;"><tr><td style="padding:17px 19px;"><div style="font-size:15px;font-weight:bold;color:#15243d;">Revenex for Android</div><div style="font-size:13px;line-height:1.5;color:#52647a;margin:4px 0 8px;">Install the school app after setting up your account.</div><a href="${escapeHtml(apk)}" style="font-size:14px;font-weight:bold;color:#204e83;">Download Revenex Android APK &nbsp;›</a></td></tr></table>` : ''}
<p style="margin:26px 0 6px;font-size:13px;line-height:1.5;color:#52647a;">Button not working? Copy this secure link into your browser.</p>
<p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;"><a href="${safeLink}" style="color:#204e83;">${safeLink}</a></p></td></tr>
<tr><td style="padding:19px 32px;background-color:#f6f8fb;border-top:1px solid #e0e6ee;font-size:12px;line-height:1.65;color:#52647a;"><strong style="color:#263b56;">Account security</strong><br>This link expires according to your school’s authentication settings. If you did not request this message, ignore it. Never share your account link.</td></tr>
</table><p style="font-size:12px;color:#52647a;margin:18px 0 0;">Revenex School ERP &nbsp;·&nbsp; Secure account services</p></td></tr></table></body></html>`;
}

export async function verifyHook(request, raw, secret, now = Date.now()) {
 const id = request.headers.get('webhook-id');
 const timestamp = request.headers.get('webhook-timestamp');
 const signatures = request.headers.get('webhook-signature') ?? '';
 if (!id || !/^[A-Za-z0-9_-]{1,200}$/.test(id) || !/^\d{1,12}$/.test(timestamp ?? '') ||
  Math.abs(now / 1000 - Number(timestamp)) > 300 || signatures.length > 2048) return false;
 try {
  const value = secret.replace(/^v1,/, '').replace(/^whsec_/, '');
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  if (bytes.length < 32) return false;
  const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const item of signatures.split(' ')) {
   const [version, signature] = item.split(',');
   if (version !== 'v1' || !signature) continue;
   const mac = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
   if (await crypto.subtle.verify('HMAC', key, mac, encoder.encode(`${id}.${timestamp}.${raw}`))) return true;
  }
 } catch { return false; }
 return false;
}

export function buildEmail(event, config) {
 const { user, email_data: email } = event ?? {};
 if (!user || typeof user.email !== 'string' || user.email.length > 254 ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) || /[\r\n]/.test(user.email)) throw new Error('Invalid recipient');
 if (!Object.hasOwn(TYPES, email?.email_action_type) || typeof email.token_hash !== 'string' ||
  !/^[A-Za-z0-9_-]{20,256}$/.test(email.token_hash)) throw new Error('Unsupported email action');
 const redirect = email.redirect_to || config.defaultRedirect;
 // Exact allowlist, no prefix matching or client-defined callback fallback.
 if (!config.allowedRedirects.includes(redirect)) throw new Error('Redirect not allowed');
 const target = new URL(redirect);
 if (target.username || target.password || target.hash ||
  !(target.protocol === 'https:' || (target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname)) ||
   ['revenex:', 'com.revenex.erp:', 'com.revenex.erp.review:'].includes(target.protocol))) throw new Error('Unsafe redirect');
 const base = new URL(config.supabaseUrl);
 if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('Unsafe Auth URL');
 const isBrowserAccountLink = ['https:', 'http:'].includes(target.protocol) &&
  target.pathname === '/auth/account' && !target.search && ['invite', 'recovery'].includes(email.email_action_type);
 const link = isBrowserAccountLink ? target : new URL('/auth/v1/verify', base);
 if (isBrowserAccountLink) {
  link.hash = new URLSearchParams({ token_hash: email.token_hash, type: email.email_action_type }).toString();
 } else {
  link.searchParams.set('token', email.token_hash);
  link.searchParams.set('type', email.email_action_type);
  link.searchParams.set('redirect_to', redirect);
 }
 const copy = COPY[email.email_action_type];
 const apk = downloadUrl(config.apkDownloadUrl);
 return { from: config.from, to: [user.email], subject: TYPES[email.email_action_type],
  html: emailCard(copy, link.href, apk),
  text: `Revenex school account\n\n${TYPES[email.email_action_type]}:\n${link.href}${apk ? `\n\nDownload Revenex Android APK:\n${apk}` : ''}\n\nThis link expires according to your school's authentication settings. If you did not request this message, ignore it. Never share this link.` };
}

export function createEmailDependencies(env, fetcher = fetch) {
 const config = { from: env.RESEND_FROM_EMAIL, supabaseUrl: env.SUPABASE_URL,
  defaultRedirect: env.AUTH_EMAIL_DEFAULT_REDIRECT, apkDownloadUrl: env.REVENEX_APK_DOWNLOAD_URL,
  allowedRedirects: (env.AUTH_EMAIL_ALLOWED_REDIRECTS ?? '').split(',').map((v) => v.trim()).filter(Boolean) };
 return { enabled: env.AUTH_EMAIL_ENABLED === 'true' && Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL && env.AUTH_EMAIL_HOOK_SECRET),
  secret: env.AUTH_EMAIL_HOOK_SECRET ?? '', config, now: () => Date.now(),
  async send(message, id) {
   const { response, data } = await fetchJson('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json',
     'Idempotency-Key': `revenex-auth/${id}` }, body: JSON.stringify(message),
   }, { fetcher, timeoutMs: 4000, maxBytes: 65536 });
   if (!response.ok || typeof data?.id !== 'string') throw new Error('Email provider unavailable');
   return data.id;
  } };
}

export async function handleEmailRequest(request, deps) {
 if (request.method !== 'POST') return json(405, { error: { message: 'POST required', http_code: 405 } });
 if (!deps.enabled) return json(503, { error: { message: 'Email delivery unavailable', http_code: 503 } });
 let raw;
 try { raw = await readText(request.body, 32768, 4000); }
 catch (error) { return json(error instanceof HttpLimitError ? error.status : 400, { error: { message: 'Invalid email request', http_code: 400 } }); }
 if (!await verifyHook(request, raw, deps.secret, deps.now())) return json(401, { error: { message: 'Invalid hook signature', http_code: 401 } });
 let message;
 try { message = buildEmail(JSON.parse(raw), deps.config); }
 catch { return json(400, { error: { message: 'Email action or callback is not permitted', http_code: 400 } }); }
 try { await deps.send(message, request.headers.get('webhook-id')); }
 catch { return json(503, { error: { message: 'Email provider did not confirm acceptance', http_code: 503 } }); }
 return json(200, {});
}
