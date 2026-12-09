import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../auth', () => ({ useAuth: () => ({ profile: { id: 'admin1', school_id: 'sch', session_id: 'ses', role: 'ADMIN', name: 'Admin', email: 'a@x.test' } }) }));
vi.mock('../api', () => ({
  listPage: vi.fn(), expenseTotals: vi.fn(), saveExpense: vi.fn(), voidExpense: vi.fn(), listRevisions: vi.fn(),
}));

import * as api from '../api';
import Expense from './Expense';

const exp = (id: string, over: object = {}) => ({
  id, school_id: 'sch', session_id: 'ses',
  payload: { id, date: '2026-11-04', category: 'SUPPLIES', paidTo: 'Sharma Stationery', amountPaise: 185000, note: 'Chart paper', recordedBy: 'Admin', status: 'ACTIVE', ...over },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listPage).mockResolvedValue({ rows: [exp('e1'), exp('e2', { paidTo: 'Old Vendor', status: 'VOID', voidReason: 'Duplicate' })], total: 2 } as never);
  vi.mocked(api.expenseTotals).mockResolvedValue({ month: 0, session: 185000, count: 1, voided: 1 });
  vi.mocked(api.listRevisions).mockResolvedValue([]);
});

describe('Expense', () => {
  it('asks the server for one page, ordered, and hides voided rows until asked', async () => {
    const user = userEvent.setup();
    render(<Expense />);
    expect(await screen.findByText('Expenses (2)')).toBeInTheDocument();
    expect(api.listPage).toHaveBeenCalledWith('expenses', expect.anything(), expect.objectContaining({ page: 0, pageSize: 25, order: { column: 'payload->>date', ascending: false } }));
    expect(screen.getByText('Sharma Stationery')).toBeInTheDocument();
    expect(screen.queryByText('Old Vendor')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Show voided'));
    expect(screen.getByText('Old Vendor')).toBeInTheDocument();
  });

  it('shows totals from the server, not from the visible page', async () => {
    render(<Expense />);
    await screen.findByText('Expenses (2)');
    await waitFor(() => expect(screen.getByText('1 records, 1 void')).toBeInTheDocument());
  });

  it('requires a reason to edit and sends it with the change', async () => {
    vi.mocked(api.saveExpense).mockResolvedValue(exp('e1') as never);
    const user = userEvent.setup();
    render(<Expense />);
    await screen.findByText('Expenses (2)');
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    const amount = within(dialog).getByLabelText('Amount (₹)');
    await user.clear(amount);
    await user.type(amount, '1900');
    expect(within(dialog).getByLabelText(/Reason for the change/)).toBeRequired();
    await user.type(within(dialog).getByLabelText(/Reason for the change/), 'Invoice was wrong');
    await user.click(within(dialog).getByRole('button', { name: 'Save change' }));
    await waitFor(() => expect(api.saveExpense).toHaveBeenCalledWith('e1', expect.objectContaining({ amountPaise: 190000 }), 'Invoice was wrong'));
  });

  it('voids only with a reason of at least three characters', async () => {
    vi.mocked(api.voidExpense).mockResolvedValue(exp('e1') as never);
    const user = userEvent.setup();
    render(<Expense />);
    await screen.findByText('Expenses (2)');
    await user.click(screen.getByRole('button', { name: 'Void' }));
    const dialog = await screen.findByRole('dialog', { name: 'Void this expense?' });
    const confirm = within(dialog).getByRole('button', { name: 'Void expense' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'ab');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'c');
    await user.click(confirm);
    await waitFor(() => expect(api.voidExpense).toHaveBeenCalledWith('e1', 'abc'));
  });

  it('shows the server error when a save is refused', async () => {
    vi.mocked(api.saveExpense).mockRejectedValue(new Error('An expense cannot be dated in the future'));
    const user = userEvent.setup();
    render(<Expense />);
    await screen.findByText('Expenses (2)');
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record expense' });
    await user.type(within(dialog).getByLabelText('Paid to'), 'Vendor');
    await user.type(within(dialog).getByLabelText('Amount (₹)'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Save expense' }));
    expect(await within(dialog).findByText('An expense cannot be dated in the future')).toBeInTheDocument();
  });
});
