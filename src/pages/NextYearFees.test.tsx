import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../auth', () => ({ useAuth: () => ({ profile: { id: 'admin1', school_id: 'sch', session_id: 'ses', role: 'ADMIN', name: 'Admin', email: 'a@x.test' } }) }));
vi.mock('../api', () => ({
  listSessions: vi.fn(), listFeeRecords: vi.fn(), listFeeDrafts: vi.fn(), feePublicationStatus: vi.fn(), feeDraftPreview: vi.fn(),
  approveFeePublication: vi.fn(), publishFeeStructure: vi.fn(), revokeFeePublication: vi.fn(), copyFeeStructure: vi.fn(), adjustFeeDraft: vi.fn(),
}));

import * as api from '../api';
import NextYearFees from './NextYearFees';

const draft = { id: 'd1', school_id: 'sch', session_id: 'next', student_id: 's1', status: 'DRAFT', created_by: 'x', created_at: '', published_at: null,
  payload: { studentId: 's1', studentName: 'Aarav Sharma', classGrade: '10', division: 'A', tuitionFee: 100000, examFee: 0, transportFee: 0, labLibraryFee: 0, discountScholarship: 0, totalFee: 100000, dueDate: '' } };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listSessions).mockResolvedValue([{ id: 'ses', school_id: 'sch', name: '2026-27' }, { id: 'next', school_id: 'sch', name: '2027-28' }] as never);
  vi.mocked(api.listFeeRecords).mockResolvedValue([] as never);
  vi.mocked(api.listFeeDrafts).mockResolvedValue([draft] as never);
  vi.mocked(api.feeDraftPreview).mockResolvedValue({ total: 1, eligible: 1, unmapped: [] });
});

describe('Next year fees publishing', () => {
  it('offers only Approve while nothing is approved, and never a Publish button', async () => {
    vi.mocked(api.feePublicationStatus).mockResolvedValue({ approved: false, session: 'next' });
    render(<NextYearFees />);
    expect(await screen.findByRole('button', { name: 'Approve publishing…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish…' })).not.toBeInTheDocument();
  });

  it('approves through a confirmation dialog that shows the preview', async () => {
    vi.mocked(api.feePublicationStatus).mockResolvedValue({ approved: false, session: 'next' });
    vi.mocked(api.approveFeePublication).mockResolvedValue({ approval_id: 'a1', session: 'next', expires_at: '', drafts: 1 });
    const user = userEvent.setup();
    render(<NextYearFees />);
    await user.click(await screen.findByRole('button', { name: 'Approve publishing…' }));
    const dialog = await screen.findByRole('dialog', { name: /Approve publishing to 2027-28/ });
    expect(within(dialog).getByText(/1 of 1 drafted student/)).toBeInTheDocument();
    expect(api.approveFeePublication).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Approval note/), 'Fees reviewed');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(api.approveFeePublication).toHaveBeenCalledWith('next', 'Fees reviewed'));
    expect(api.publishFeeStructure).not.toHaveBeenCalled();
  });

  it('publishes only after approval exists, through the publish dialog', async () => {
    vi.mocked(api.feePublicationStatus).mockResolvedValue({ approved: true, session: 'next', approved_by: 'Principal', expires_at: new Date(Date.now() + 3600e3).toISOString() });
    vi.mocked(api.publishFeeStructure).mockResolvedValue({ published: 1, skipped: 0, unmapped: [], session: 'next' });
    const user = userEvent.setup();
    render(<NextYearFees />);
    await user.click(await screen.findByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog', { name: /Publish fee structure to 2027-28/ });
    expect(api.publishFeeStructure).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(api.publishFeeStructure).toHaveBeenCalledWith('next'));
  });

  it('shows the server refusal when publishing is rejected', async () => {
    vi.mocked(api.feePublicationStatus).mockResolvedValue({ approved: true, session: 'next', expires_at: new Date(Date.now() + 3600e3).toISOString() });
    vi.mocked(api.publishFeeStructure).mockRejectedValue(new Error('Publishing needs a current approval for this session'));
    const user = userEvent.setup();
    render(<NextYearFees />);
    await user.click(await screen.findByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await within(dialog).findByText('Publishing needs a current approval for this session')).toBeInTheDocument();
  });
});
