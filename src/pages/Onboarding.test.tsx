import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const authState = {
  loading: false, needsOnboarding: true, profile: null,
  signOut: vi.fn(), refreshProfile: vi.fn(async () => {}),
};
vi.mock('../auth', () => ({ useAuth: () => authState }));
vi.mock('../api', () => ({ mySchoolOnboardingRequest: vi.fn(), submitSchoolOnboarding: vi.fn() }));
vi.mock('../supabase', () => ({
  supabase: { auth: { getUser: vi.fn(async () => ({ data: { user: { email: 'founder@school.test' } } })) } },
}));

import * as api from '../api';
import Onboarding from './Onboarding';

const request = {
  id: 'onb1', requester_id: 'u1', school_id: 'green_valley', school_name: 'Green Valley School',
  session_id: 'green_2027', session_name: '2027-28', principal_name: 'Asha Rao',
  principal_email: 'founder@school.test', ownership_evidence: 'Trust deed reference GV-001',
  state: 'SUBMITTED', version: 1, decision_note: '', decided_by: null, decided_at: null,
  activated_at: null, created_at: '2026-12-15T00:00:00Z', updated_at: '2026-12-15T00:00:00Z',
};

function renderIt() {
  return render(<MemoryRouter><Onboarding /></MemoryRouter>);
}

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('School name (required)'), 'Green Valley School');
  await user.type(screen.getByLabelText('School ID (required)'), 'green_valley');
  await user.type(screen.getByLabelText('Academic session name (required)'), '2027-28');
  await user.type(screen.getByLabelText('Session ID (required)'), 'green_2027');
  await user.type(screen.getByLabelText('Principal name (required)'), 'Asha Rao');
  await user.type(screen.getByLabelText(/Ownership evidence/), 'Trust deed reference GV-001');
}

beforeEach(() => {
  vi.resetAllMocks();
  authState.loading = false;
  authState.needsOnboarding = true;
  authState.refreshProfile.mockResolvedValue(undefined);
  vi.mocked(api.mySchoolOnboardingRequest).mockResolvedValue(null);
});

describe('School onboarding request', () => {
  it('submits the request fields for an unlinked confirmed account', async () => {
    vi.mocked(api.submitSchoolOnboarding).mockResolvedValue({ request_id: 'onb1', state: 'SUBMITTED', version: 1, created: true });
    const user = userEvent.setup();
    renderIt();
    expect(await screen.findByText('Signed in as founder@school.test')).toBeInTheDocument();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Submit request' }));
    await waitFor(() => expect(api.submitSchoolOnboarding).toHaveBeenCalledWith({
      schoolId: 'green_valley', schoolName: 'Green Valley School',
      sessionId: 'green_2027', sessionName: '2027-28',
      principalName: 'Asha Rao', ownershipEvidence: 'Trust deed reference GV-001',
    }));
    expect(await screen.findByText('Request submitted for operator review.')).toBeInTheDocument();
  });

  it('shows a pending request without offering a duplicate submit', async () => {
    vi.mocked(api.mySchoolOnboardingRequest).mockResolvedValue(request as never);
    renderIt();
    expect(await screen.findByText('Awaiting operator review')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
  });

  it('shows the rejection reason and resubmits a corrected request', async () => {
    vi.mocked(api.mySchoolOnboardingRequest).mockResolvedValue({
      ...request, state: 'REJECTED', version: 2, decision_note: 'Evidence does not name the trust.',
    } as never);
    vi.mocked(api.submitSchoolOnboarding).mockResolvedValue({ request_id: 'onb1', state: 'SUBMITTED', version: 3, created: false, reopened: true });
    const user = userEvent.setup();
    renderIt();
    expect(await screen.findByText('Reason: Evidence does not name the trust.')).toBeInTheDocument();
    expect(screen.getByLabelText('School name (required)')).toHaveValue('Green Valley School');
    await user.clear(screen.getByLabelText(/Ownership evidence/));
    await user.type(screen.getByLabelText(/Ownership evidence/), 'Corrected trust deed reference GV-001 page 2');
    await user.click(screen.getByRole('button', { name: 'Submit request' }));
    await waitFor(() => expect(api.submitSchoolOnboarding).toHaveBeenCalledWith(expect.objectContaining({
      ownershipEvidence: 'Corrected trust deed reference GV-001 page 2',
    })));
    expect(await screen.findByText('Corrected request submitted for operator review.')).toBeInTheDocument();
  });

  it('reloads the profile after activation so the new Principal can continue', async () => {
    vi.mocked(api.mySchoolOnboardingRequest).mockResolvedValue({
      ...request, state: 'ACTIVATED', version: 3, activated_at: '2026-12-15T01:00:00Z',
    } as never);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Check again and continue' }));
    await waitFor(() => expect(authState.refreshProfile).toHaveBeenCalled());
  });

  it('shows a submit failure without claiming the request was accepted', async () => {
    vi.mocked(api.submitSchoolOnboarding).mockRejectedValue(new Error('A confirmed sign-in is required'));
    const user = userEvent.setup();
    renderIt();
    expect(await screen.findByLabelText('School name (required)')).toBeInTheDocument();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Submit request' }));
    expect(await screen.findByText('A confirmed sign-in is required')).toBeInTheDocument();
    expect(screen.queryByText('Request submitted for operator review.')).not.toBeInTheDocument();
  });
});
