import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import ReceiptRefunds from './ReceiptRefunds';
import * as api from '../api';

vi.mock('../api', () => ({
  listReceiptRefunds: vi.fn(), requestFeeRefund: vi.fn(), reviewFeeRefund: vi.fn(), runFeeRefund: vi.fn(),
}));

const ctx = { schoolId: 'school', sessionId: 'year' };
const receipt = {
  id: 'receipt-id', order_id: 'order', school_id: 'school', session_id: 'year',
  payment_id: 'payment', receipt_no: 'TEST-1', amount: 10000, created_at: '2026-12-13',
};
const requested: api.FeeRefund = {
  id: 'refund-id', amount: 1234, requested_by: 'first-admin', approved_by: null,
  status: 'REQUESTED', reason: 'Duplicate charge', created_at: '2026-12-13',
};

function open(actorId: string) {
  render(<ReceiptRefunds ctx={ctx} receipt={receipt} actorId={actorId} onClose={() => {}} />);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listReceiptRefunds).mockResolvedValue([]);
});

test('retries an uncertain refund request with the same reference and integer paise', async () => {
  vi.mocked(api.requestFeeRefund).mockRejectedValueOnce(new Error('Request timed out')).mockResolvedValueOnce(undefined);
  open('first-admin');
  await screen.findByText('No refund requests for this receipt.');
  fireEvent.change(screen.getByRole('textbox', { name: 'Refund amount (INR)' }), { target: { value: '12.34' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Reason for refund' }), { target: { value: 'Duplicate charge' } });
  fireEvent.click(screen.getByRole('button', { name: 'Request refund' }));
  await screen.findByText('Request timed out');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Request refund' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Request refund' }));
  await screen.findByText('Refund requested. A different administrator must review it.');
  const calls = vi.mocked(api.requestFeeRefund).mock.calls;
  expect(calls[0].slice(0, 3)).toEqual(['receipt-id', 1234, 'Duplicate charge']);
  expect(calls[1]).toEqual(calls[0]);
});

test('read-only history shows refund status without request or review actions', async () => {
  vi.mocked(api.listReceiptRefunds).mockResolvedValue([{ ...requested, status: 'PROCESSED' }]);
  render(<ReceiptRefunds ctx={ctx} receipt={receipt} actorId="accountant" readOnly onClose={() => {}} />);
  await screen.findByText('Refund history is read-only for this role.');
  expect(screen.getByText('PROCESSED')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Request refund' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Submit TEST refund' })).toBeNull();
});

test('the requester sees the approval requirement without an approval action', async () => {
  vi.mocked(api.listReceiptRefunds).mockResolvedValue([requested]);
  open('first-admin');
  await screen.findByText('Awaiting another administrator');
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
});

test('a different reviewer confirms approval and later submits the existing reference', async () => {
  vi.mocked(api.listReceiptRefunds).mockResolvedValueOnce([requested])
    .mockResolvedValue([{ ...requested, approved_by: 'second-admin', status: 'APPROVED' }]);
  vi.mocked(api.reviewFeeRefund).mockResolvedValue(undefined);
  vi.mocked(api.runFeeRefund).mockResolvedValue(undefined);
  open('second-admin');
  fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
  expect(api.reviewFeeRefund).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Submit TEST refund' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(api.runFeeRefund).toHaveBeenCalledWith('refund-id', 'execute'));
  expect(api.reviewFeeRefund).toHaveBeenCalledWith('refund-id', true);
});
