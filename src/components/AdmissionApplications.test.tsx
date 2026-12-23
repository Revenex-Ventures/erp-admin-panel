import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => ({
  listAdmissions: vi.fn(), listStaffProfiles: vi.fn(), listAdmissionDocuments: vi.fn(), listAdmissionHistory: vi.fn(),
  submitAdmission: vi.fn(), reviewAdmission: vi.fn(), allocateSection: vi.fn(), finalizeAdmission: vi.fn(), deleteDraftAdmission: vi.fn(),
  createAdmission: vi.fn(), updateAdmission: vi.fn(), findAdmissionDuplicates: vi.fn(),
  listStudentParentLinks: vi.fn(), linkParentStudent: vi.fn(), adminCreateAccount: vi.fn(),
  uploadAdmissionDocument: vi.fn(), removeAdmissionDocument: vi.fn(), getSignedDocumentUrl: vi.fn(), validateDocumentFile: vi.fn(() => null),
}));

import * as api from '../api';
import AdmissionApplications from './AdmissionApplications';

const ctx = { schoolId: 'sch', sessionId: 'ses' };
const classes = [{ id: 'c7', school_id: 'sch', session_id: 'ses', grade: '7' }, { id: 'c8', school_id: 'sch', session_id: 'ses', grade: '8' }];
const sections = [
  { id: 's7a', school_id: 'sch', session_id: 'ses', class_id: 'c7', division: 'A' },
  { id: 's8a', school_id: 'sch', session_id: 'ses', class_id: 'c8', division: 'A' },
];
const base = {
  id: 'app1', school_id: 'sch', session_id: 'ses', status: 'DRAFT', requested_class_id: 'c7', allocated_section_id: null, student_id: null,
  applicant: { name: 'Ananya Verma', dob: '2015-04-12' }, guardians: [{ relation: 'Father', name: 'Vikram Verma', phone: '9800011122' }],
  previous_school: {}, domicile: {}, remarks: '', verification_remark: '', admission_number: null, version: 1, created_by: 'u', reviewed_by: null,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', submitted_at: null, reviewed_at: null,
};
const app = (over: object) => ({ ...base, ...over });
const setList = (rows: object[]) => vi.mocked(api.listAdmissions).mockResolvedValue(rows as never);

function renderIt() {
  return render(<AdmissionApplications ctx={ctx} userId="u" classes={classes as never} sections={sections as never} onEnrolled={vi.fn()} />);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listStaffProfiles).mockResolvedValue([{ id: 'par1', role: 'PARENT', name: 'Vikram Verma', email: 'v@x.test', school_id: 'sch', session_id: 'ses' }] as never);
  vi.mocked(api.listAdmissionDocuments).mockResolvedValue([]);
  vi.mocked(api.listAdmissionHistory).mockResolvedValue([]);
  vi.mocked(api.listStudentParentLinks).mockResolvedValue([]);
  vi.mocked(api.validateDocumentFile).mockReturnValue(null);
});

describe('Admission applications', () => {
  it('lists applications with status and filters by status', async () => {
    setList([base, app({ id: 'app2', status: 'APPROVED', applicant: { name: 'Rohan Das' } })]);
    const user = userEvent.setup();
    renderIt();
    expect(await screen.findByText('Applications (2)')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Status'), 'APPROVED');
    expect(screen.getByText('Applications (1)')).toBeInTheDocument();
    expect(screen.queryByText('Ananya Verma')).not.toBeInTheDocument();
  });

  it('submits a draft with its current version', async () => {
    setList([base]);
    vi.mocked(api.submitAdmission).mockResolvedValue({ ...base, status: 'SUBMITTED', version: 2 } as never);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(api.submitAdmission).toHaveBeenCalledWith('app1', 1));
  });

  it('shows the server message when submit is refused', async () => {
    setList([base]);
    vi.mocked(api.submitAdmission).mockRejectedValue(new Error('Cannot submit. Missing: a photo'));
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('Cannot submit. Missing: a photo')).toBeInTheDocument();
  });

  it('only offers sections of the requested class when allocating', async () => {
    setList([app({ status: 'APPROVED', version: 4 })]);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    const select = within(dialog).getByLabelText('Section');
    const options = within(select).getAllByRole('option').map((o) => o.textContent);
    expect(options).toContain('7-A');
    expect(options).not.toContain('8-A');
  });

  it('requires a reason before reject is enabled, then confirms', async () => {
    setList([app({ status: 'SUBMITTED', version: 2 })]);
    vi.mocked(api.reviewAdmission).mockResolvedValue({ ...base, status: 'REJECTED' } as never);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    const reject = within(dialog).getByRole('button', { name: 'Reject' });
    expect(reject).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Remark/), 'Age below the class minimum');
    expect(reject).toBeEnabled();
    await user.click(reject);
    expect(api.reviewAdmission).not.toHaveBeenCalled();
    const confirm = (await screen.findAllByRole('dialog')).at(-1)!;
    await user.click(within(confirm).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(api.reviewAdmission).toHaveBeenCalledWith('app1', 'REJECTED', 'Age below the class minimum', null, 2));
  });

  it('enrolls only after confirmation and passes fee in paise', async () => {
    setList([app({ status: 'APPROVED', allocated_section_id: 's7a', version: 5 })]);
    vi.mocked(api.finalizeAdmission).mockResolvedValue({ ...base, status: 'ENROLLED' } as never);
    const onEnrolled = vi.fn();
    const user = userEvent.setup();
    render(<AdmissionApplications ctx={ctx} userId="u" classes={classes as never} sections={sections as never} onEnrolled={onEnrolled} />);
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Annual fee/), '25000.50');
    await user.click(within(dialog).getByRole('button', { name: 'Enroll student' }));
    expect(api.finalizeAdmission).not.toHaveBeenCalled();
    const confirm = (await screen.findAllByRole('dialog')).at(-1)!;
    await user.click(within(confirm).getByRole('button', { name: 'Enroll' }));
    await waitFor(() => expect(api.finalizeAdmission).toHaveBeenCalledWith('app1', 2500050, [], 5));
    await waitFor(() => expect(onEnrolled).toHaveBeenCalled());
  });

  it('hides edit, submit and review actions on an enrolled application', async () => {
    setList([app({ status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a' })]);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    for (const name of ['Edit', 'Submit', 'Delete draft', 'Approve', 'Reject', 'Enroll student']) {
      expect(within(dialog).queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(within(dialog).getByText('ADM-00001')).toBeInTheDocument();
  });

  it('links an existing parent to an enrolled student from the guardian panel', async () => {
    setList([app({ status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a' })]);
    vi.mocked(api.linkParentStudent).mockResolvedValue({ id: 'link1', created: true });
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Link existing parent' }));
    await user.selectOptions(within(dialog).getByLabelText('Parent account (required)'), 'par1');
    await user.click(within(dialog).getByRole('button', { name: 'Link parent' }));
    await waitFor(() => expect(api.linkParentStudent).toHaveBeenCalledWith('par1', 'stu1'));
    expect(await within(dialog).findByText(/Parent linked to this student/)).toBeInTheDocument();
  });

  it('shows already-linked parents instead of offering them again', async () => {
    setList([app({ status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a' })]);
    vi.mocked(api.listStudentParentLinks).mockResolvedValue([{ id: 'link1', school_id: 'sch', session_id: 'ses', parent_id: 'par1', student_id: 'stu1' }]);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText(/Vikram Verma \(v@x\.test\)/).length).toBeGreaterThan(0);
    await user.click(await within(dialog).findByRole('button', { name: 'Link existing parent' }));
    expect(within(dialog).getByText(/No unlinked active parent accounts/)).toBeInTheDocument();
  });

  it('invites one new guardian for the enrolled student through the account function', async () => {
    setList([app({
      status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a',
      guardians: [{ relation: 'Mother', name: 'Meera Verma', phone: '9800011122', email: 'meera@x.test' }],
    })]);
    vi.mocked(api.adminCreateAccount).mockResolvedValue({ ok: true, invited: true });
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Invite new guardian' }));
    expect(within(dialog).getByLabelText('Guardian name (required)')).toHaveValue('Meera Verma');
    expect(within(dialog).getByLabelText('Guardian email (required)')).toHaveValue('meera@x.test');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    await waitFor(() => expect(api.adminCreateAccount).toHaveBeenCalledWith(
      { action: 'create', role: 'PARENT', name: 'Meera Verma', email: 'meera@x.test', studentId: 'stu1' }, 'invite',
    ));
    expect(await within(dialog).findByText(/Guardian invited and linked/)).toBeInTheDocument();
  });

  it('refuses a duplicate guardian email and points to the existing account', async () => {
    setList([app({ status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a' })]);
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Invite new guardian' }));
    await user.type(within(dialog).getByLabelText('Guardian name (required)'), 'Vikram Verma');
    await user.type(within(dialog).getByLabelText('Guardian email (required)'), 'v@x.test');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/already exists \(Vikram Verma\)/);
    expect(within(dialog).getByRole('button', { name: 'Send invitation' })).toBeDisabled();
    expect(api.adminCreateAccount).not.toHaveBeenCalled();
  });

  it('shows a failed guardian invitation without claiming success', async () => {
    setList([app({
      status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a',
      guardians: [{ relation: 'Mother', name: 'Meera Verma', phone: '9800011122', email: 'meera@x.test' }],
    })]);
    vi.mocked(api.adminCreateAccount).mockResolvedValue({ ok: false, error: 'Email domain is not permitted' });
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Invite new guardian' }));
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText('Email domain is not permitted')).toBeInTheDocument();
    expect(within(dialog).queryByText(/Guardian invited and linked/)).not.toBeInTheDocument();
  });

  it('reports unconfirmed email delivery after the guardian account is created', async () => {
    setList([app({
      status: 'ENROLLED', admission_number: 'ADM-00001', student_id: 'stu1', allocated_section_id: 's7a',
      guardians: [{ relation: 'Mother', name: 'Meera Verma', phone: '9800011122', email: 'meera@x.test' }],
    })]);
    vi.mocked(api.adminCreateAccount).mockResolvedValue({ ok: true, invited: false });
    const user = userEvent.setup();
    renderIt();
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Invite new guardian' }));
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText(/Email delivery could not be confirmed/)).toBeInTheDocument();
  });
});
