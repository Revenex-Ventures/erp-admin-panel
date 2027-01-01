import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AccountLink, RequestPasswordReset } from './AccountLink';

const auth = vi.hoisted(() => ({
  verifyOtp: vi.fn(), setSession: vi.fn(), getUser: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(), profileRead: vi.fn(),
  mfa: { listFactors: vi.fn(), challenge: vi.fn(), verify: vi.fn() },
}));
vi.mock('../supabase', () => ({
  envConfigured: true,
  supabase: { auth: { resetPasswordForEmail: auth.resetPasswordForEmail } },
  createAccountLinkClient: () => ({ auth, from: () => ({ select: () => ({ eq: () => ({ limit: auth.profileRead }) }) }) }),
}));
const token = 'synthetic_account_link_token_hash';
const user = { id: 'synthetic-user', email: 'synthetic@example.test' };
const accessToken = 'header.payload.signature';
const refreshToken = 'synthetic_refresh_token_value_123456';

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/auth/account');
  auth.signOut.mockResolvedValue({ error: null });
  auth.profileRead.mockResolvedValue({ data: [{ role: 'ACCOUNTANT' }], error: null });
});

async function fill() {
  await userEvent.type(screen.getByLabelText('Email address'), user.email);
  await userEvent.click(screen.getByRole('button', { name: 'Set Password' }));
  await screen.findByLabelText('New password');
  await userEvent.type(screen.getByLabelText('New password'), 'Synthetic-password-9');
  await userEvent.type(screen.getByLabelText('Confirm password'), 'Synthetic-password-9');
  await userEvent.click(screen.getByRole('button', { name: 'Update Password' }));
}

it('rejects an ambiguous invite callback without verifying it', () => {
  window.location.hash = `type=invite&token_hash=${token}&type=recovery`;
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  expect(screen.getByText(/invalid, expired or already used/)).toBeInTheDocument();
  expect(auth.verifyOtp).not.toHaveBeenCalled();
});

it('scrubs the fragment and consumes the invitation through the isolated client', async () => {
  window.location.hash = `type=invite&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValue({ data: { user }, error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  expect(window.location.hash).toBe('');
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  await fill();
  expect(await screen.findByRole('status')).toHaveTextContent('Password successfully updated');
  expect(auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({ type: 'invite', token_hash: token });
  expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password: 'Synthetic-password-9' });
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

it('consumes an implicit-flow invite from the site root without leaving the token in the URL', async () => {
  window.history.replaceState(null, '', '/');
  window.location.hash = `access_token=${accessToken}&refresh_token=${refreshToken}&expires_in=3600&token_type=bearer&type=invite`;
  auth.setSession.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValue({ data: { user }, error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  expect(window.location.hash).toBe('');
  expect(screen.queryByText(/invalid, expired or already used/)).not.toBeInTheDocument();
  await fill();
  expect(await screen.findByRole('status')).toHaveTextContent('Password successfully updated');
  expect(auth.setSession).toHaveBeenCalledExactlyOnceWith({ access_token: accessToken, refresh_token: refreshToken });
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password: 'Synthetic-password-9' });
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

it('offers password setup for a verified session callback without a type', async () => {
  window.location.hash = `access_token=${accessToken}&refresh_token=${refreshToken}&token_type=bearer`;
  auth.setSession.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValue({ data: { user }, error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Set your account password' })).toBeInTheDocument();
  await fill();
  expect(await screen.findByRole('status')).toHaveTextContent('Password successfully updated');
  expect(auth.setSession).toHaveBeenCalledExactlyOnceWith({ access_token: accessToken, refresh_token: refreshToken });
});

it('directs a student to Android after password recovery', async () => {
  window.location.hash = `type=recovery&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValue({ data: { user }, error: null });
  auth.profileRead.mockResolvedValue({ data: [{ role: 'STUDENT' }], error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  await fill();
  expect(await screen.findByRole('status')).toHaveTextContent('Revenex Android app');
  expect(screen.queryByRole('link', { name: 'Go to sign-in' })).not.toBeInTheDocument();
});

it('does not change the password for an expired link or mismatched identity', async () => {
  window.location.hash = `type=recovery&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user: { id: 'other-user' } } });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  await userEvent.type(screen.getByLabelText('Email address'), user.email);
  await userEvent.click(screen.getByRole('button', { name: 'Set Password' }));
  expect(await screen.findByText(/invalid, expired or already used/)).toBeInTheDocument();
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it('requests recovery using the exact browser account callback', async () => {
  auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  render(<MemoryRouter><RequestPasswordReset /></MemoryRouter>);
  await userEvent.type(screen.getByLabelText('School email address'), 'synthetic@example.test');
  await userEvent.click(screen.getByRole('button', { name: 'Request reset link' }));
  expect(await screen.findByRole('status')).toHaveTextContent('If this address is registered');
  expect(auth.resetPasswordForEmail).toHaveBeenCalledExactlyOnceWith('synthetic@example.test', {
    redirectTo: window.location.origin + '/auth/account',
  });
});

it('accepts a token-hash callback delivered in the query string and scrubs query and fragment', async () => {
  window.history.replaceState(null, '', `/auth/account?type=recovery&token_hash=${token}`);
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValue({ data: { user }, error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  expect(window.location.search).toBe('');
  expect(window.location.hash).toBe('');
  expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
  await fill();
  expect(await screen.findByRole('status')).toHaveTextContent('Password successfully updated');
  expect(auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({ type: 'recovery', token_hash: token });
});

it('tells the user when GoTrue reports the link expired or was already used', () => {
  window.location.hash = 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid';
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  expect(screen.getByText(/expired or was already used/)).toBeInTheDocument();
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  expect(auth.verifyOtp).not.toHaveBeenCalled();
});

it('keeps a verified recovery session for a stronger-password retry', async () => {
  window.location.hash = `type=recovery&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'weak_password', status: 422 } })
    .mockResolvedValueOnce({ data: { user }, error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  await fill();
  expect(await screen.findByText(/does not meet the account policy/)).toBeInTheDocument();
  expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
  await userEvent.clear(screen.getByLabelText('New password'));
  await userEvent.clear(screen.getByLabelText('Confirm password'));
  await userEvent.type(screen.getByLabelText('New password'), 'Another-unique-synthetic-password-19');
  await userEvent.type(screen.getByLabelText('Confirm password'), 'Another-unique-synthetic-password-19');
  await userEvent.click(screen.getByRole('button', { name: 'Update Password' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Password successfully updated');
  expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
  expect(auth.updateUser).toHaveBeenCalledTimes(2);
});

it('rejects an incorrect email without consuming the original link twice or sending another email', async () => {
  window.location.hash = `type=recovery&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  await userEvent.type(screen.getByLabelText('Email address'), 'wrong@example.test');
  await userEvent.click(screen.getByRole('button', { name: 'Set Password' }));
  expect(await screen.findByText(/registered email address for this recovery link/)).toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText('Email address'));
  await userEvent.type(screen.getByLabelText('Email address'), user.email);
  await userEvent.click(screen.getByRole('button', { name: 'Set Password' }));
  expect(await screen.findByLabelText('New password')).toBeInTheDocument();
  expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
  expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
});

it('lets the recipient reveal and hide each password entry independently', async () => {
  window.location.hash = `type=recovery&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  await userEvent.type(screen.getByLabelText('Email address'), user.email);
  await userEvent.click(screen.getByRole('button', { name: 'Set Password' }));
  await screen.findByLabelText('New password');
  const password = screen.getByLabelText('New password') as HTMLInputElement;
  const confirmation = screen.getByLabelText('Confirm password') as HTMLInputElement;
  expect(password.type).toBe('password');
  expect(confirmation.type).toBe('password');
  await userEvent.click(screen.getByRole('button', { name: 'Show new password' }));
  expect(password.type).toBe('text');
  expect(confirmation.type).toBe('password');
  await userEvent.click(screen.getByRole('button', { name: 'Show confirmation password' }));
  expect(confirmation.type).toBe('text');
  await userEvent.click(screen.getByRole('button', { name: 'Hide new password' }));
  expect(password.type).toBe('password');
  expect(confirmation.type).toBe('text');
});

it('requires the existing authenticator when Supabase rejects an AAL1 password change', async () => {
  window.location.hash = `type=recovery&token_hash=${token}`;
  auth.verifyOtp.mockResolvedValue({ data: { session: {}, user }, error: null });
  auth.getUser.mockResolvedValue({ data: { user } });
  auth.updateUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'insufficient_aal', status: 401 } })
    .mockResolvedValueOnce({ data: { user }, error: null });
  auth.mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: 'factor-1', status: 'verified' }] }, error: null });
  auth.mfa.challenge.mockResolvedValue({ data: { id: 'challenge-1' }, error: null });
  auth.mfa.verify.mockResolvedValue({ data: {}, error: null });
  render(<MemoryRouter><AccountLink /></MemoryRouter>);
  await fill();
  expect(await screen.findByText(/requires its authenticator/)).toBeInTheDocument();
  expect(screen.getByText(/Another password email will not bypass MFA/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Authenticator code'), '123456');
  await userEvent.click(screen.getByRole('button', { name: 'Update Password' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Password successfully updated');
  expect(auth.mfa.challenge).toHaveBeenCalledExactlyOnceWith({ factorId: 'factor-1' });
  expect(auth.mfa.verify).toHaveBeenCalledExactlyOnceWith({ factorId: 'factor-1', challengeId: 'challenge-1', code: '123456' });
  expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
});
