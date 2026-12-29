import { expect, it } from 'vitest';
import { isAccountLinkLocation, looksLikeAuthCallback, looksLikeAuthCallbackUrl, readAccountCallback } from './accountCallback';

const tokenHash = 'synthetic_account_link_token_hash';
const accessToken = 'header.payload.signature';
const refreshToken = 'synthetic_refresh_token_value_123456';

it('reads a token-hash invite callback', () => {
  expect(readAccountCallback(`#type=invite&token_hash=${tokenHash}`)).toEqual({
    kind: 'otp', type: 'invite', token: tokenHash,
  });
});

it('reads an implicit recovery callback from the site root', () => {
  expect(readAccountCallback(`#access_token=${accessToken}&refresh_token=${refreshToken}&expires_in=3600&token_type=bearer&type=recovery`)).toEqual({
    kind: 'session', type: 'recovery', accessToken, refreshToken,
  });
});

it('accepts a verified implicit session when GoTrue omits the action type', () => {
  expect(readAccountCallback(`#access_token=${accessToken}&refresh_token=${refreshToken}&expires_in=3600&token_type=bearer`)).toEqual({
    kind: 'session', type: 'account', accessToken, refreshToken,
  });
});

it('rejects ambiguous, unknown and malformed callbacks without exposing the secret', () => {
  expect(readAccountCallback(`#type=invite&token_hash=${tokenHash}&type=recovery`)).toBeNull();
  expect(readAccountCallback(`#type=magiclink&token_hash=${tokenHash}`)).toBeNull();
  expect(readAccountCallback(`#type=invite&token_hash=short`)).toBeNull();
  expect(readAccountCallback(`#access_token=${accessToken}&type=invite`)).toBeNull();
  expect(readAccountCallback(`#access_token=not-a-jwt&refresh_token=${refreshToken}&type=invite`)).toBeNull();
  expect(readAccountCallback('')).toBeNull();
});

it('detects callback hashes but ignores ordinary fragments', () => {
  expect(looksLikeAuthCallback(`#access_token=${accessToken}&type=invite`)).toBe(true);
  expect(looksLikeAuthCallback(`#section&token_hash=${tokenHash}`)).toBe(true);
  expect(looksLikeAuthCallback('#pricing')).toBe(false);
});

it('reads callbacks that arrive in the query string as well as the fragment', () => {
  expect(readAccountCallback('', `?type=recovery&token_hash=${tokenHash}`)).toEqual({
    kind: 'otp', type: 'recovery', token: tokenHash,
  });
  expect(readAccountCallback('', `?access_token=${accessToken}&refresh_token=${refreshToken}&type=recovery`)).toEqual({
    kind: 'session', type: 'recovery', accessToken, refreshToken,
  });
  // Duplicate keys split across the query and fragment are ambiguous and rejected.
  expect(readAccountCallback(`#access_token=${accessToken}`, `?access_token=${accessToken}`)).toBeNull();
});

it('accepts opaque token characters that are not strict base64url', () => {
  const token = 'header.payload.signature';
  const opaqueRefresh = 'v1+abc/def==ghi_jkl-mno.pqr~stu';
  expect(readAccountCallback(`#access_token=${token}&refresh_token=${encodeURIComponent(opaqueRefresh)}&type=recovery`)).toEqual({
    kind: 'session', type: 'recovery', accessToken: token, refreshToken: opaqueRefresh,
  });
});

it('accepts the hosted recovery callback shape with a twelve-character refresh token', () => {
  const shortRefresh = 'abc123DEF456';
  expect(readAccountCallback(`#access_token=${accessToken}&expires_at=1800000000&expires_in=3600&refresh_token=${shortRefresh}&sb=1&token_type=bearer&type=recovery`)).toEqual({
    kind: 'session', type: 'recovery', accessToken, refreshToken: shortRefresh,
  });
});

it('reports provider error codes for expired or already-used links', () => {
  expect(readAccountCallback('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toEqual({
    kind: 'error', code: 'otp_expired',
  });
  expect(readAccountCallback('', '?error=access_denied&error_code=otp_expired')).toEqual({
    kind: 'error', code: 'otp_expired',
  });
  expect(readAccountCallback('#error=access_denied&error_code=bad%20code')).toEqual({
    kind: 'error', code: 'unknown',
  });
});

it('recognises a PKCE code callback instead of treating it as an ordinary route', () => {
  expect(readAccountCallback('', '?code=aaaaaaaaaaaaaaaaaaaa')).toEqual({ kind: 'error', code: 'pkce' });
  expect(looksLikeAuthCallbackUrl('?code=aaaaaaaaaaaaaaaaaaaa', '')).toBe(true);
});

it('detects callbacks in the query string for the portal-client guard', () => {
  expect(looksLikeAuthCallbackUrl(`?access_token=${accessToken}&type=invite`, '')).toBe(true);
  expect(looksLikeAuthCallbackUrl('', `#token_hash=${tokenHash}`)).toBe(true);
  expect(looksLikeAuthCallbackUrl('?tab=fees', '#pricing')).toBe(false);
});
it('Google callback sessions stay in portal auth and explicit recovery stays isolated', () => {
  const location = { pathname: '/auth/callback/', search: '', hash: `#access_token=${accessToken}` };
  expect(isAccountLinkLocation(location)).toBe(false);
  expect(isAccountLinkLocation({ ...location, search: '?code=aaaaaaaaaaaaaaaaaaaa', hash: '' })).toBe(false);
  expect(isAccountLinkLocation({ ...location, hash: `${location.hash}&type=recovery` })).toBe(true);
  expect(isAccountLinkLocation({ ...location, pathname: '/auth/account', hash: '' })).toBe(true);
});
