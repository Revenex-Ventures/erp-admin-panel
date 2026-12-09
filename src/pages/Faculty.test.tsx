import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../auth', () => ({ useAuth: () => ({ profile: { id: 'admin1', school_id: 'sch', session_id: 'ses', role: 'ADMIN', name: 'Admin', email: 'a@x.test' } }) }));
vi.mock('../api', () => ({
  listPage: vi.fn(), listSections: vi.fn(), listClasses: vi.fn(), listSectionTeachers: vi.fn(), listRevisions: vi.fn(),
  adminCreateAccount: vi.fn(), adminSetActive: vi.fn(), saveFacultyProfile: vi.fn(), setTeacherSections: vi.fn(), setTeacherArchived: vi.fn(),
}));

import * as api from '../api';
import Faculty from './Faculty';

const teacher = (id: string, name: string, over: object = {}) => ({
  id, school_id: 'sch', session_id: 'ses', profile_id: `prof_${id}`,
  payload: { id, name, employeeId: 'E1', department: 'Maths', designation: 'Teacher', qualification: '', phone: '', subjects: ['Maths'], assignedClasses: [], experienceYears: 3, weeklyPeriods: 20, ...over },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listPage).mockResolvedValue({ rows: [teacher('t1', 'Marcus Vance')], total: 1 } as never);
  vi.mocked(api.listSections).mockResolvedValue([{ id: 's10a', school_id: 'sch', session_id: 'ses', class_id: 'c10', division: 'A' }, { id: 's10b', school_id: 'sch', session_id: 'ses', class_id: 'c10', division: 'B' }] as never);
  vi.mocked(api.listClasses).mockResolvedValue([{ id: 'c10', school_id: 'sch', session_id: 'ses', grade: '10' }] as never);
  vi.mocked(api.listSectionTeachers).mockResolvedValue([{ id: 'x', school_id: 'sch', session_id: 'ses', section_id: 's10a', profile_id: 'prof_t1' }] as never);
});

describe('Faculty', () => {
  it('lists active faculty from the server with their real section assignments', async () => {
    render(<Faculty />);
    expect(await screen.findByText('Active faculty (1)')).toBeInTheDocument();
    expect(api.listPage).toHaveBeenCalledWith('teachers', expect.anything(), expect.objectContaining({ notEq: { 'payload->>status': 'ARCHIVED' } }));
    await waitFor(() => expect(screen.getByText('10-A')).toBeInTheDocument());
  });

  it('creates a teacher login with sections and shows the temporary password once', async () => {
    vi.mocked(api.adminCreateAccount).mockResolvedValue({ ok: true, userId: 'u', temporaryPassword: 'Temp1234!' });
    const user = userEvent.setup();
    render(<Faculty />);
    await screen.findByText('Active faculty (1)');
    await user.click(screen.getByRole('button', { name: 'Add faculty' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add faculty' });
    await user.type(within(dialog).getByLabelText(/Full name/), 'Priya Sharma');
    await user.type(within(dialog).getByLabelText(/Login email/), 'priya@school.test');
    await user.selectOptions(within(dialog).getByLabelText(/Sections taught/), ['s10b']);
    await user.click(within(dialog).getByRole('button', { name: 'Add faculty' }));
    await waitFor(() => expect(api.adminCreateAccount).toHaveBeenCalledWith(expect.objectContaining({ role: 'TEACHER', name: 'Priya Sharma', email: 'priya@school.test', sectionIds: ['s10b'] })));
    expect(await screen.findByText('Temp1234!')).toBeInTheDocument();
  });

  it('saves profile changes and section changes through the validated calls', async () => {
    vi.mocked(api.saveFacultyProfile).mockResolvedValue(teacher('t1', 'Marcus Vance') as never);
    vi.mocked(api.setTeacherSections).mockResolvedValue(teacher('t1', 'Marcus Vance') as never);
    const user = userEvent.setup();
    render(<Faculty />);
    await screen.findByText('Active faculty (1)');
    await waitFor(() => expect(screen.getByText('10-A')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Marcus Vance' });
    await user.selectOptions(within(dialog).getByLabelText(/Sections taught/), ['s10b']);
    await user.type(within(dialog).getByLabelText(/Reason/), 'Timetable change');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.saveFacultyProfile).toHaveBeenCalledWith('t1', expect.objectContaining({ name: 'Marcus Vance' }), 'Timetable change'));
    await waitFor(() => expect(api.setTeacherSections).toHaveBeenCalledWith('t1', expect.arrayContaining(['s10a', 's10b']), 'Timetable change'));
  });

  it('archives with a reason, then switches the login off', async () => {
    vi.mocked(api.setTeacherArchived).mockResolvedValue(teacher('t1', 'Marcus Vance') as never);
    vi.mocked(api.adminSetActive).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<Faculty />);
    await screen.findByText('Active faculty (1)');
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('dialog', { name: 'Archive Marcus Vance?' });
    const confirm = within(dialog).getByRole('button', { name: 'Archive' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Resigned');
    await user.click(confirm);
    await waitFor(() => expect(api.setTeacherArchived).toHaveBeenCalledWith('t1', true, 'Resigned'));
    await waitFor(() => expect(api.adminSetActive).toHaveBeenCalledWith('prof_t1', false));
  });

  it('says so when the record is archived but the login could not be switched off', async () => {
    vi.mocked(api.setTeacherArchived).mockResolvedValue(teacher('t1', 'Marcus Vance') as never);
    vi.mocked(api.adminSetActive).mockResolvedValue({ ok: false, error: 'Account store rejected the request (500).' });
    const user = userEvent.setup();
    render(<Faculty />);
    await screen.findByText('Active faculty (1)');
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Resigned');
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText(/could not be switched off/)).toBeInTheDocument();
  });
});
