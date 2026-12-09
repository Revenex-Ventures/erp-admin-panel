import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../auth', () => ({ useAuth: () => ({ profile: { id: 'admin1', school_id: 'sch', session_id: 'ses', role: 'ADMIN', name: 'Admin', email: 'a@x.test' } }) }));
vi.mock('../api', () => ({ listPage: vi.fn(), saveCatalogRecord: vi.fn(), deleteCatalogRecord: vi.fn(), listRevisions: vi.fn() }));

import * as api from '../api';
import Library from './Library';

const book = (id: string, title: string) => ({
  id, school_id: 'sch', session_id: 'ses',
  payload: { id, title, author: 'A. Author', isbn: '1', category: 'Fiction', totalCopies: 5, availableCopies: 5, issuedCount: 0, shelfLocation: 'F1' },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listPage).mockResolvedValue({ rows: [book('b1', 'The Time Machine')], total: 41 } as never);
  vi.mocked(api.listRevisions).mockResolvedValue([]);
});

describe('Library', () => {
  it('shows the server total and pages through the server', async () => {
    const user = userEvent.setup();
    render(<Library />);
    expect(await screen.findByText('Catalogue (41 titles)')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-25 of 41')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(api.listPage).toHaveBeenLastCalledWith('library_books', expect.anything(), expect.objectContaining({ page: 1 })));
  });

  it('searches on the server after a short pause and returns to the first page', async () => {
    const user = userEvent.setup();
    render(<Library />);
    await screen.findByText('Catalogue (41 titles)');
    await user.type(screen.getByLabelText('Search'), 'time');
    await waitFor(() => expect(api.listPage).toHaveBeenLastCalledWith('library_books', expect.anything(), expect.objectContaining({ search: 'time', page: 0 })));
  });

  it('removes a book only after a reason is typed', async () => {
    vi.mocked(api.deleteCatalogRecord).mockResolvedValue();
    const user = userEvent.setup();
    render(<Library />);
    await screen.findByText('Catalogue (41 titles)');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove this book?' });
    expect(within(dialog).getByRole('button', { name: 'Remove book' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Damaged beyond repair');
    await user.click(within(dialog).getByRole('button', { name: 'Remove book' }));
    await waitFor(() => expect(api.deleteCatalogRecord).toHaveBeenCalledWith('library_books', 'b1', 'Damaged beyond repair'));
  });

  it('shows the refusal when copies are still issued', async () => {
    vi.mocked(api.deleteCatalogRecord).mockRejectedValue(new Error('Some copies are still issued. Return them before removing the book'));
    const user = userEvent.setup();
    render(<Library />);
    await screen.findByText('Catalogue (41 titles)');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Old stock');
    await user.click(within(dialog).getByRole('button', { name: 'Remove book' }));
    expect(await within(dialog).findByText(/still issued/)).toBeInTheDocument();
  });

  it('does not send a client-controlled issued counter when saving', async () => {
    vi.mocked(api.saveCatalogRecord).mockResolvedValue({ id: 'b1', payload: {} } as never);
    const user = userEvent.setup();
    render(<Library />);
    await screen.findByText('Catalogue (41 titles)');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saveCatalogRecord).toHaveBeenCalled());
    const sent = vi.mocked(api.saveCatalogRecord).mock.calls[0][2] as Record<string, unknown>;
    expect('issuedCount' in sent).toBe(false);
  });
});
