import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../auth', () => ({
  useAuth: () => ({ profile: { id: 'parent1', school_id: 'sch', session_id: 'ses', role: 'PARENT', name: 'Parent', email: 'p@x.test' } }),
}));
vi.mock('../api', () => ({
  listLinkedChildren: vi.fn(), listNotices: vi.fn(), listPage: vi.fn(), childTransport: vi.fn(), listChildReceipts: vi.fn(),
}));

import * as api from '../api';
import ParentPortal from './ParentPortal';

const child = {
  id: 'child1', school_id: 'sch', session_id: 'ses', section_id: 'sec1', profile_id: null,
  payload: { id: 'child1', name: 'Aarav Sharma', admissionNumber: 'A-100', classGrade: '8', division: 'B' },
};
const fee = {
  id: 'fee1', school_id: 'sch', session_id: 'ses', section_id: 'sec1', student_id: 'child1',
  payload: {
    studentId: 'child1', studentName: 'Aarav Sharma', classGrade: '8', division: 'B',
    tuitionFee: 500000, examFee: 50000, transportFee: 0, labLibraryFee: 0, discountScholarship: 25000,
    totalFee: 525000, paidAmount: 150000, status: 'PARTIAL', dueDate: '30 Nov 2026',
    transactions: [{ transactionId: 'pay_1', amount: 150000, date: '2026-10-25', method: 'Razorpay Test', status: 'SUCCESS' }],
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listLinkedChildren).mockResolvedValue([child] as never);
  vi.mocked(api.listNotices).mockResolvedValue([] as never);
  vi.mocked(api.listChildReceipts).mockResolvedValue([{
    id: 'r1', school_id: 'sch', session_id: 'ses', order_id: 'o1', payment_id: 'pay_1',
    receipt_no: 'RCP-1', amount: 150000, created_at: '2026-10-25T09:06:00Z',
  }] as never);
  vi.mocked(api.childTransport).mockRejectedValue(new Error('No transport assigned'));
  vi.mocked(api.listPage).mockImplementation(async (table: string) => {
    if (table === 'fee_records') return { rows: [fee], total: 1 } as never;
    return { rows: [], total: 0 } as never;
  });
});

test('shows each linked child fee summary, payment history and payment handoff', async () => {
  const user = userEvent.setup();
  render(<ParentPortal />);
  expect((await screen.findAllByText('Aarav Sharma')).length).toBeGreaterThan(0);
  expect(screen.getByText('Pay at the school office or in the Revenex app.')).toBeInTheDocument();
  expect(await screen.findByText(/5,250/)).toBeInTheDocument();
  expect(screen.getByText(/Outstanding/)).toBeInTheDocument();
  expect(api.listPage).toHaveBeenCalledWith('fee_records', expect.anything(), expect.objectContaining({
    eq: { student_id: 'child1' },
  }));
  expect(api.listPage).toHaveBeenCalledWith('marks', expect.anything(), expect.objectContaining({
    eq: { student_id: 'child1', published: true },
  }));
  expect(api.listChildReceipts).toHaveBeenCalledWith(expect.objectContaining({ schoolId: 'sch', sessionId: 'ses' }), 'child1');

  await user.click(screen.getByText('Fee details'));
  expect(await screen.findByText(/Tuition fee/)).toBeInTheDocument();
  expect(screen.getByText(/Exam fee/)).toBeInTheDocument();
  expect(screen.getByText(/Discount or scholarship/)).toBeInTheDocument();
  expect(screen.queryByText(/Transport fee/)).toBeNull();
  expect(screen.getByText(/Razorpay Test/)).toBeInTheDocument();
  expect(screen.getByText(/pay_1/)).toBeInTheDocument();
  expect(screen.getByText(/RCP-1/)).toBeInTheDocument();
});
