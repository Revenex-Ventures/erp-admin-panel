export const ACCOUNT_PATH = '/auth/account';
export const OAUTH_CALLBACK_PATH = '/auth/callback';

/**
 * Supabase email links arrive in one of two shapes:
 *  - OTP (custom template with {{ .TokenHash }}): `#token_hash=...&type=invite|recovery`
 *  - Implicit (default template, {{ .ConfirmationURL }}): `#access_token=...&refresh_token=...
 *    &expires_in=...&token_type=bearer&type=invite|recovery`
 *
 * Depending on the Auth template/settings the same parameters can arrive in the query string or
 * the fragment, so both are read. GoTrue redirects an already-used/expired link with
 * `error=access_denied&error_code=otp_expired`, which is reported as a safe error code instead of
 * being treated as a malformed link. Values are only ever read into memory so the fragment can be
 * scrubbed from the address bar immediately; they must never be logged or stored.
 */
export type AccountCallback =
  | { kind: 'otp'; type: 'invite' | 'recovery'; token: string }
  | { kind: 'session'; type: 'invite' | 'recovery' | 'account'; accessToken: string; refreshToken: string }
  | { kind: 'error'; code: string };

const MAX_HASH_LENGTH = 8192;
const OTP_TOKEN = /^[A-Za-z0-9_-]{20,256}$/;
// Access/refresh tokens are opaque to the browser and validated by GoTrue via setSession. We only
// reject whitespace/control characters and absurd lengths so a valid token is never misclassified.
const OPAQUE = /^[A-Za-z0-9._~+/=-]{12,4096}$/;
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

/** Cheap presence check used before the app mounts so a callback hash is never treated as a route. */
export function looksLikeAuthCallback(hash: string): boolean {
  if (typeof hash !== 'string' || hash.length < 2 || hash.length > MAX_HASH_LENGTH) return false;
  return /(?:^#|[#&])(?:access_token|token_hash)=/.test(hash);
}

const CALLBACK_PARAM = /(?:^|[?#&])(?:access_token|token_hash|error_code|error_description)=/;
const CODE_PARAM = /(?:^|[?#&])code=[A-Za-z0-9._~-]{10,}/;

/** Detects callback parameters in either the query string or the fragment (used to keep the portal
 * client from auto-consuming a one-time account-link session). */
export function looksLikeAuthCallbackUrl(search: string, hash: string): boolean {
  const check = (value: string) => typeof value === 'string' && value.length >= 2 &&
    value.length <= MAX_HASH_LENGTH && (CALLBACK_PARAM.test(value) || CODE_PARAM.test(value));
  return check(search) || check(hash);
}

export function isAccountLinkLocation({ pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>): boolean {
  const path = pathname.replace(/\/+$/, '');
  if (path === ACCOUNT_PATH) return true;
  if (!looksLikeAuthCallbackUrl(search, hash)) return false;
  if (path !== OAUTH_CALLBACK_PATH) return true;
  // The Google callback also carries a code or a session. Only explicitly identified email
  // links belong to the ephemeral password-setup client on this route.
  return [search, hash].some((value) => {
    const params = new URLSearchParams(value.slice(1));
    return params.has('token_hash') || params.getAll('type').some((type) => type === 'invite' || type === 'recovery');
  });
}

export function readAccountCallback(hash: string, search = ''): AccountCallback | null {
  if (typeof hash !== 'string' || typeof search !== 'string' ||
    hash.length > MAX_HASH_LENGTH || search.length > MAX_HASH_LENGTH) return null;

  const hashBody = hash.startsWith('#') ? hash.slice(1) : hash;
  const searchBody = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(searchBody);
  const fragment = new URLSearchParams(hashBody);
  for (const [key, value] of fragment) {
    if (params.has(key)) return null;
    params.append(key, value);
  }
  if (params.size === 0) return null;

  const errorCode = params.get('error_code') ?? params.get('error');
  if (errorCode) {
    return { kind: 'error', code: SAFE_CODE.test(errorCode) ? errorCode : 'unknown' };
  }
  if (params.has('code')) return { kind: 'error', code: 'pkce' };

  const types = params.getAll('type');
  if (types.length > 1) return null;
  const type = types[0] ?? null;
  if (type !== null && type !== 'invite' && type !== 'recovery') return null;

  const tokenHashes = params.getAll('token_hash');
  if (tokenHashes.length > 1) return null;
  const tokenHash = tokenHashes[0];
  if (tokenHash) {
    if ((type !== 'invite' && type !== 'recovery') || !OTP_TOKEN.test(tokenHash)) return null;
    if (params.has('access_token') || params.has('refresh_token')) return null;
    return { kind: 'otp', type, token: tokenHash };
  }

  const accessTokens = params.getAll('access_token');
  const refreshTokens = params.getAll('refresh_token');
  if (accessTokens.length !== 1 || refreshTokens.length !== 1) return null;
  const accessToken = accessTokens[0];
  const refreshToken = refreshTokens[0];
  if (!accessToken || !refreshToken) return null;
  if (accessToken.length < 20 || !OPAQUE.test(accessToken)) return null;
  if (!OPAQUE.test(refreshToken)) return null;
  // GoTrue may omit `type` after it has already verified the email token and issued a
  // session. Both actions use the same password setup; setSession/getUser validate it.
  return { kind: 'session', type: type ?? 'account', accessToken, refreshToken };
}
