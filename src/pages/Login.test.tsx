import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const auth = {
  mfaStage: 'none' as 'none' | 'enroll' | 'challenge' | 'ok',
  profile: null as unknown,
  authError: null as string | null,
  signIn: vi.fn(), signInWithGoogle: vi.fn(), signOut: vi.fn(), refreshProfile: vi.fn(),
};
vi.mock('../auth', () => ({ useAuth: () => auth }));
vi.mock('../supabase', () => ({
  envConfigured: true,
  supabase: { auth: { mfa: {
    listFactors: vi.fn(), enroll: vi.fn(), unenroll: vi.fn(), challenge: vi.fn(), verify: vi.fn(),
  } } },
}));

import { supabase } from '../supabase';
import { isolatedDemoEndpoint } from '../lib/demoBackend';
import Login from './Login';
const mfa = supabase.auth.mfa as unknown as Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(auth, { mfaStage: 'none', profile: null, authError: null });
});

describe('Login', () => {
  it('keeps local demo sign-in on the approved password-based paths', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    if (isolatedDemoEndpoint) {
      expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Sign in with school ID' })).toBeInTheDocument();
    }
  });

  it('shows the server-side rejection for an account with no school profile', () => {
    auth.authError = 'No school profile is linked to this account. Ask your school administrator to create one.';
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.getByText(/No school profile is linked/)).toBeInTheDocument();
  });

  it('enrols a TOTP factor, then verifies the code and refreshes the session', async () => {
    Object.assign(auth, { mfaStage: 'enroll', profile: { id: 'u' } });
    mfa.listFactors.mockResolvedValue({ data: { all: [{ id: 'old', factor_type: 'totp', status: 'unverified' }], totp: [] } });
    mfa.unenroll.mockResolvedValue({});
    mfa.enroll.mockResolvedValue({ data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;utf8,<svg/>', secret: 'ABCDEF' } }, error: null });
    mfa.challenge.mockResolvedValue({ data: { id: 'c1' }, error: null });
    mfa.verify.mockResolvedValue({ error: null });
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(await screen.findByText('ABCDEF')).toBeInTheDocument();
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'old' });
    await userEvent.type(screen.getByLabelText('Authenticator code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
    await waitFor(() => expect(mfa.verify).toHaveBeenCalledWith({ factorId: 'f1', challengeId: 'c1', code: '123456' }));
    expect(auth.refreshProfile).toHaveBeenCalled();
  });

  it('shows a wrong-code error and does not continue', async () => {
    Object.assign(auth, { mfaStage: 'challenge', profile: { id: 'u' } });
    mfa.listFactors.mockResolvedValue({ data: { all: [], totp: [{ id: 'f9' }] }, error: null });
    mfa.challenge.mockResolvedValue({ data: { id: 'c2' }, error: null });
    mfa.verify.mockResolvedValue({ error: { message: 'Invalid TOTP code entered' } });
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.type(await screen.findByLabelText('Authenticator code'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
    expect(await screen.findByText('Invalid TOTP code entered')).toBeInTheDocument();
    expect(auth.refreshProfile).not.toHaveBeenCalled();
  });
});
