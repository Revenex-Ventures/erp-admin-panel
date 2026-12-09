import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../auth', () => ({ useAuth: () => ({ profile: { id: 'admin1', school_id: 'sch', session_id: 'ses', role: 'ADMIN', name: 'Admin', email: 'a@x.test' } }) }));
vi.mock('../api', () => ({
  listParentLinks: vi.fn(),
  listParentProfiles: vi.fn(),
  listStudents: vi.fn(),
  linkParentStudent: vi.fn(),
  unlinkParentStudent: vi.fn(),
}));

import * as api from '../api';
import ParentLinks from './ParentLinks';

const parent = { id: 'p1', school_id: 'sch', session_id: 'ses', role: 'PARENT', name: 'Rajesh Sharma', email: 'rajesh@x.test' };
const student = (id: string, name: string, adm: string) => ({
  id, school_id: 'sch', session_id: 'ses', section_id: 'sec', profile_id: null,
  payload: { id, name, admissionNumber: adm, classGrade: '10', division: 'A', parentName: 'Rajesh Sharma', parentPhone: '1', parentEmail: '' },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listParentProfiles).mockResolvedValue([parent] as never);
  vi.mocked(api.listStudents).mockResolvedValue([student('s1', 'Aarav Sharma', 'A-1'), student('s2', 'Diya Patel', 'A-2')] as never);
  vi.mocked(api.listParentLinks).mockResolvedValue([{ id: 'l1', school_id: 'sch', session_id: 'ses', parent_id: 'p1', student_id: 's1' }] as never);
});

describe('ParentLinks', () => {
  it('lists links and the students that still have no parent', async () => {
    render(<ParentLinks />);
    expect(await screen.findByText('Parent-student links (1)')).toBeInTheDocument();
    expect(screen.getByText('Students with no linked parent (1)')).toBeInTheDocument();
    // Diya has no link, Aarav does: Diya appears once (unlinked list), Aarav once (links table).
    expect(screen.getAllByText('Diya Patel')).toHaveLength(1);
    expect(screen.getAllByText('Aarav Sharma')).toHaveLength(1);
  });

  it('keeps Link disabled until a parent and a student are chosen, then calls the API', async () => {
    vi.mocked(api.linkParentStudent).mockResolvedValue({ id: 'l2', created: true });
    const user = userEvent.setup();
    render(<ParentLinks />);
    await screen.findByText('Parent-student links (1)');
    await user.click(screen.getByRole('button', { name: 'Link a parent' }));
    const dialog = await screen.findByRole('dialog', { name: 'Link a parent to a student' });
    const dialogLink = within(dialog).getByRole('button', { name: 'Link' });
    expect(dialogLink).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText(/Parent account/), 'p1');
    expect(dialogLink).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText(/Student \(required\)/), 's2');
    expect(dialogLink).toBeEnabled();
    await user.click(dialogLink);
    await waitFor(() => expect(api.linkParentStudent).toHaveBeenCalledWith('p1', 's2'));
    expect(await screen.findByText('Parent linked to the student.')).toBeInTheDocument();
  });

  it('asks for confirmation before unlinking and shows server errors', async () => {
    vi.mocked(api.unlinkParentStudent).mockRejectedValue(new Error('Link not found'));
    const user = userEvent.setup();
    render(<ParentLinks />);
    await screen.findByText('Parent-student links (1)');
    await user.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(api.unlinkParentStudent).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', { name: 'Unlink this parent?' });
    await user.click(within(dialog).getByRole('button', { name: 'Unlink' }));
    await waitFor(() => expect(api.unlinkParentStudent).toHaveBeenCalledWith('l1'));
    expect(await screen.findByText('Link not found')).toBeInTheDocument();
  });
});
