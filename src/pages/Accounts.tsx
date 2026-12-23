import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import PrincipalRecovery from '../components/PrincipalRecovery';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';
import type { AdminAccountResult, Profile } from '../types';

type CreatableRole = 'TEACHER' | 'CLASS_TEACHER' | 'ACCOUNTANT' | 'PARENT' | 'STUDENT' | 'LIBRARIAN' | 'TRANSPORT_MANAGER';
const CREATABLE: { value: CreatableRole; label: string }[] = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'TEACHER', label: 'Teacher' },
  { value: 'CLASS_TEACHER', label: 'Class teacher' },
  { value: 'ACCOUNTANT', label: 'Accountant' },
  { value: 'PARENT', label: 'Parent' },
  { value: 'LIBRARIAN', label: 'Librarian' },
  { value: 'TRANSPORT_MANAGER', label: 'Transport manager' },
];

function TempPasswordBox({ password, onDone }: { password: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="muted" style={{ fontSize: 13 }}>
        Share this temporary password with the person directly. It is shown once and cannot be recovered later;
        if it is lost, reset the password again.
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0' }}>
        <code style={{ fontSize: 16, padding: '8px 12px', background: '#f3f4f6', borderRadius: 6, letterSpacing: 0.5 }}>{password}</code>
        <button
          className="btn secondary"
          onClick={() => { navigator.clipboard?.writeText(password).then(() => setCopied(true)).catch(() => setCopied(false)); }}
        >{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <div className="modal-actions">
        <button className="btn" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

export default function Accounts() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listStaffProfiles(ctx), [ctx.schoolId, ctx.sessionId]);
  const refs = useAsync(async () => {
    const [students, sections, classes, subjects] = await Promise.all([
      api.listStudents(ctx), api.listSections(ctx), api.listClasses(ctx), api.listSubjects(ctx),
    ]);
    return { students, sections, classes, subjects };
  }, [ctx.schoolId, ctx.sessionId]);

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [delivery, setDelivery] = useState<'invite' | 'create'>('invite');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CreatableRole>('TEACHER');
  const [studentId, setStudentId] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('Teacher');
  const [qualification, setQualification] = useState('');
  const [phone, setPhone] = useState('');
  const [subjectText, setSubjectText] = useState('');
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [inviteTarget, setInviteTarget] = useState<Profile | null>(null);
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetMfaTarget, setResetMfaTarget] = useState<Profile | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Profile | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<Profile | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  function resetForm() {
    setName(''); setEmail(''); setRole('TEACHER'); setStudentId(''); setStudentQuery(''); setDepartment('');
    setDesignation('Teacher'); setQualification(''); setPhone(''); setSubjectText(''); setSectionIds([]);
  }

  async function run(fn: () => Promise<AdminAccountResult>, onTempPassword: (pw: string) => void, close: () => void, done?: string) {
    setBusy(true); setActionError(null); setNotice(null);
    try {
      const r = await fn();
      if (!r.ok) { setActionError(r.error ?? 'Action failed'); return; }
      if (r.temporaryPassword) onTempPassword(r.temporaryPassword);
      if (r.invited === false) setNotice('The account is saved. Email delivery could not be confirmed. Use Resend invitation to retry.');
      else if (done) setNotice(r.loginId ? `${done} Login ID: ${r.loginId}` : done);
      close();
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally { setBusy(false); }
  }

  if (loading || refs.loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;
  if (refs.error || !refs.data) return <ErrorBox message={refs.error ?? 'Failed to load students and sections'} />;

  const { students, sections, classes } = refs.data;
  const gradeOf = (classId: string) => classes.find((c) => c.id === classId)?.grade ?? classId;
  const active = data.filter((p) => !p.deactivated_at).length;
  const f = filter.trim().toLowerCase();
  const visible = data.filter((p) => (!roleFilter || p.role === roleFilter) && (!f || p.name.toLowerCase().includes(f) || p.email.toLowerCase().includes(f)));
  const sq = studentQuery.trim().toLowerCase();
  const studentChoices = students.filter((s) => !sq || s.payload.name.toLowerCase().includes(sq) || s.payload.admissionNumber.toLowerCase().includes(sq)).slice(0, 50);
  const needsStudent = role === 'STUDENT';
  const isTeacher = role === 'TEACHER' || role === 'CLASS_TEACHER';
  const valid = name.trim().length >= 3 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && (!needsStudent || !!studentId);

  async function create() {
    await run(
      () => api.adminCreateAccount({
        action: 'create', role, name: name.trim(), email: email.trim(),
        studentId: studentId || undefined,
        ...(isTeacher ? {
          department: department.trim(), designation: designation.trim() || 'Teacher', qualification: qualification.trim(),
          phone: phone.trim(), subjects: subjectText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12), sectionIds,
        } : {}),
      }, delivery),
      (pw) => setTempPassword(pw),
      () => { resetForm(); if (delivery === 'invite') setCreating(false); },
      delivery === 'invite' ? 'Invitation requested. Ask the recipient to check their email.' : 'Account created.',
    );
  }

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Name or email" /></Field>
        <Field inline label="Role">
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All</option>
            {[...new Set(data.map((p) => p.role))].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <div className="spacer" />
        {profile?.role === 'ADMIN' && (
          <button className="btn secondary" onClick={() => setRecoveryOpen(true)}>Principal MFA recovery</button>
        )}
        <button className="btn primary" onClick={() => { setCreating(true); setActionError(null); setNotice(null); }}>New account</button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        Create staff, parent and student logins, reset passwords, deactivate or reactivate an account. Deactivated accounts lose
        access to the school app and its data immediately. Temporary passwords are shown once.
      </p>
      {notice && <p className="hint" role="status">{notice}</p>}
      {actionError && !creating && !inviteTarget && !resetTarget && !resetMfaTarget && !deactivateTarget && !reactivateTarget && <ErrorBox message={actionError} />}

      <Card title={`Login accounts (${visible.length} shown, ${data.length} total, ${active} active)`}>
        {visible.length === 0 ? <Empty>No accounts match.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {visible.map((p) => {
                const deactivated = !!p.deactivated_at;
                const isSelf = p.id === profile!.id;
                return (
                  <tr key={p.id}>
                    <td>{p.name}{isSelf ? <span className="muted"> (you)</span> : null}</td>
                    <td data-label="Role">{p.role}</td>
                    <td data-label="Email">{p.email}</td>
                    <td data-label="Status"><Pill tone={deactivated ? 'bad' : 'ok'}>{deactivated ? 'Deactivated' : 'Active'}</Pill></td>
                    <td data-label="Actions">
                      {isSelf ? <span className="muted" style={{ fontSize: 12 }}>-</span> : (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {deactivated ? (
                            <button className="btn secondary" onClick={() => { setReactivateTarget(p); setActionError(null); }}>Reactivate</button>
                          ) : (
                            <>
                              {CREATABLE.some(({ value }) => value === p.role) && (
                                <button className="btn secondary" onClick={() => { setInviteTarget(p); setActionError(null); }}>Resend invitation</button>
                              )}
                              <button className="btn secondary" onClick={() => { setResetTarget(p); setActionError(null); }}>Reset password</button>
                              {p.role === 'ADMIN' && (
                                <button className="btn secondary" onClick={() => { setResetMfaTarget(p); setActionError(null); }}>Reset sign-in security</button>
                              )}
                              <button className="btn secondary" onClick={() => { setDeactivateTarget(p); setActionError(null); }}>Deactivate</button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {recoveryOpen && <PrincipalRecovery profiles={data} actorId={profile!.id} onClose={() => setRecoveryOpen(false)} />}

      {creating && (
        <Modal title="New login account" onClose={() => { setCreating(false); setTempPassword(null); }} wide>
          {tempPassword ? <TempPasswordBox password={tempPassword} onDone={() => { setTempPassword(null); setCreating(false); }} /> : (
            <div>
              <div className="grid-2">
                <Field label="Full name (required)"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meena Rao" maxLength={120} /></Field>
                <Field label="Email (required)"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" maxLength={160} /></Field>
                <Field label="Role">
                  <select value={role} onChange={(e) => setRole(e.target.value as CreatableRole)}>
                    {CREATABLE.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </Field>
              </div>

              {(role === 'PARENT' || role === 'STUDENT') && (
                <>
                  <Field label={role === 'STUDENT' ? 'Student this login belongs to (required)' : 'Link to a student (optional, more can be added in Parent Links)'}>
                    <input value={studentQuery} onChange={(e) => { setStudentQuery(e.target.value); setStudentId(''); }} placeholder="Search name or admission number" />
                  </Field>
                  <select aria-label="Student" value={studentId} onChange={(e) => setStudentId(e.target.value)} size={Math.min(6, Math.max(2, studentChoices.length))} style={{ width: '100%' }}>
                    {studentChoices.map((s) => <option key={s.id} value={s.id}>{s.payload.name} · {s.payload.admissionNumber} · {s.payload.classGrade}{s.payload.division}{s.profile_id ? ' (has login)' : ''}</option>)}
                  </select>
                </>
              )}

              {isTeacher && (
                <>
                  <div className="grid-2">
                    <Field label="Department"><input value={department} onChange={(e) => setDepartment(e.target.value)} maxLength={80} /></Field>
                    <Field label="Designation"><input value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={80} /></Field>
                    <Field label="Qualification"><input value={qualification} onChange={(e) => setQualification(e.target.value)} maxLength={120} /></Field>
                    <Field label="Phone"><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={24} /></Field>
                    <Field label="Subjects (comma separated)"><input value={subjectText} onChange={(e) => setSubjectText(e.target.value)} /></Field>
                  </div>
                  <Field label="Sections taught (hold Ctrl or Cmd to pick several, up to 12)">
                    <select multiple size={Math.min(6, Math.max(3, sections.length))} value={sectionIds}
                      onChange={(e) => setSectionIds(Array.from(e.target.selectedOptions).slice(0, 12).map((o) => o.value))}>
                      {sections.map((s) => <option key={s.id} value={s.id}>{gradeOf(s.class_id)}-{s.division}</option>)}
                    </select>
                  </Field>
                </>
              )}
              <Field label="Account setup">
                <select value={delivery} disabled={busy} onChange={(e) => setDelivery(e.target.value as typeof delivery)}>
                  <option value="invite">Send email invitation</option>
                  <option value="create">Create with a temporary password</option>
                </select>
              </Field>
              <p className="muted" style={{ fontSize: 12 }}>
                {delivery === 'invite'
                  ? 'The recipient uses the link to set their own password.'
                  : 'Share the one-time display of the temporary password directly. Ask the recipient to change it after signing in.'}
              </p>
              {actionError && <ErrorBox message={actionError} />}
              <div className="modal-actions">
                <button className="btn secondary" onClick={() => setCreating(false)}>Cancel</button>
                <button className="btn" disabled={busy || !valid} onClick={create}>{busy ? 'Working…' : delivery === 'invite' ? 'Send invitation' : 'Create account'}</button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {inviteTarget && (
        <Modal title="Resend invitation" onClose={() => { if (!busy) setInviteTarget(null); }}>
          <p>Send a fresh invitation to {inviteTarget.email} if this account is still waiting for activation.</p>
          {actionError && <ErrorBox message={actionError} />}
          <div className="modal-actions">
            <button className="btn secondary" disabled={busy} onClick={() => setInviteTarget(null)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={() => void run(
              () => api.adminResendInvitation(inviteTarget.id), () => {}, () => setInviteTarget(null), 'Invitation requested.',
            )}>{busy ? 'Requesting…' : 'Resend invitation'}</button>
          </div>
        </Modal>
      )}

      {resetTarget && (
        <Modal title={`Reset password - ${resetTarget.name}`} onClose={() => { setResetTarget(null); setTempPassword(null); }}>
          {tempPassword ? <TempPasswordBox password={tempPassword} onDone={() => { setTempPassword(null); setResetTarget(null); }} /> : (
            <div>
              <p>Reset the password for <strong>{resetTarget.name}</strong> ({resetTarget.email})? They will need the new temporary password to sign in again.</p>
              {actionError && <ErrorBox message={actionError} />}
              <div className="modal-actions">
                <button className="btn secondary" onClick={() => setResetTarget(null)}>Cancel</button>
                <button className="btn" disabled={busy}
                  onClick={() => run(() => api.adminResetPassword(resetTarget.id), (pw) => setTempPassword(pw), () => {})}>{busy ? 'Resetting...' : 'Reset password'}</button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {resetMfaTarget && (
        <Modal title={`Reset sign-in security - ${resetMfaTarget.name}`} onClose={() => setResetMfaTarget(null)}>
          <div>
            <p>Remove every authenticator app registered for <strong>{resetMfaTarget.name}</strong> ({resetMfaTarget.email})?
            Use this only when they lost the device holding their authenticator. They keep their password and will
            set up a new authenticator at the next sign-in. This does not change their password.</p>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setResetMfaTarget(null)}>Cancel</button>
              <button className="btn" disabled={busy}
                onClick={() => run(() => api.adminResetMfa(resetMfaTarget.id), () => {}, () => setResetMfaTarget(null), 'Sign-in security reset. The account will set up a new authenticator at next sign-in.')}>{busy ? 'Resetting...' : 'Reset sign-in security'}</button>
            </div>
          </div>
        </Modal>
      )}

      {deactivateTarget && (
        <Modal title={`Deactivate - ${deactivateTarget.name}`} onClose={() => setDeactivateTarget(null)}>
          <div>
            <p>Deactivate <strong>{deactivateTarget.name}</strong> ({deactivateTarget.email})? They immediately lose
            access to the school app and its data, even on devices already signed in. Their records stay in place.</p>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setDeactivateTarget(null)}>Cancel</button>
              <button className="btn" disabled={busy}
                onClick={() => run(() => api.adminSetActive(deactivateTarget.id, false), () => {}, () => setDeactivateTarget(null), 'Account deactivated.')}>{busy ? 'Deactivating...' : 'Deactivate'}</button>
            </div>
          </div>
        </Modal>
      )}

      {reactivateTarget && (
        <Modal title={`Reactivate - ${reactivateTarget.name}`} onClose={() => setReactivateTarget(null)}>
          <div>
            <p>Restore sign-in and data access for <strong>{reactivateTarget.name}</strong> ({reactivateTarget.email})?
            Their previous password still applies. Use Reset password afterwards if you are unsure who knows it.</p>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setReactivateTarget(null)}>Cancel</button>
              <button className="btn" disabled={busy}
                onClick={() => run(() => api.adminSetActive(reactivateTarget.id, true), () => {}, () => setReactivateTarget(null), 'Account reactivated.')}>{busy ? 'Reactivating...' : 'Reactivate'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
