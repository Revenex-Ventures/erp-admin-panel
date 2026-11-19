import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';
import type { AdminAccountResult, Profile } from '../types';

const CREATABLE: { value: 'TEACHER' | 'ACCOUNTANT' | 'PARENT'; label: string }[] = [
  { value: 'TEACHER', label: 'Teacher' },
  { value: 'ACCOUNTANT', label: 'Accountant' },
  { value: 'PARENT', label: 'Parent' },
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

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'TEACHER' | 'ACCOUNTANT' | 'PARENT'>('TEACHER');
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Profile | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(fn: () => Promise<AdminAccountResult>, onTempPassword: (pw: string) => void, close: () => void) {
    setBusy(true); setActionError(null);
    try {
      const r = await fn();
      if (!r.ok) { setActionError(r.error ?? 'Action failed'); return; }
      if (r.temporaryPassword) onTempPassword(r.temporaryPassword);
      close();
      reload();
    } finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const active = data.filter((p) => !p.deactivated_at).length;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Create staff and parent logins, reset passwords or deactivate an account. Deactivated accounts lose
          access to the school app and its data immediately. Temporary passwords are shown once.
        </div>
        <button className="btn" onClick={() => { setCreating(true); setActionError(null); }}>New account</button>
      </div>

      {actionError && !creating && !resetTarget && !deactivateTarget && <ErrorBox message={actionError} />}

      <Card title={`Login accounts (${data.length}, ${active} active)`}>
        {data.length === 0 ? <Empty>No accounts yet.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((p) => {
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
                          <button className="btn secondary" disabled={deactivated}
                            title={deactivated ? 'Deactivated accounts cannot sign in; reactivation is handled by support.' : undefined}
                            onClick={() => { setResetTarget(p); setActionError(null); }}>Reset password</button>
                          <button className="btn secondary" disabled={deactivated}
                            title={deactivated ? 'Already deactivated.' : undefined}
                            onClick={() => { setDeactivateTarget(p); setActionError(null); }}>Deactivate</button>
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

      {creating && (
        <Modal title="New login account" onClose={() => setCreating(false)}>
          {tempPassword ? <TempPasswordBox password={tempPassword} onDone={() => { setTempPassword(null); setCreating(false); }} /> : (
            <div>
              <Field label="Full name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meena Rao" /></Field>
              <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></Field>
              <Field label="Role">
                <select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                  {CREATABLE.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </Field>
              <p className="muted" style={{ fontSize: 12 }}>
                The account is created for this school with a temporary password, shown once after creation.
              </p>
              {actionError && <ErrorBox message={actionError} />}
              <div className="modal-actions">
                <button className="btn secondary" onClick={() => setCreating(false)}>Cancel</button>
                <button className="btn" disabled={busy || name.trim().length < 3 || !email.includes('@')}
                  onClick={() => run(
                    () => api.adminCreateAccount({ action: 'create', role, name: name.trim(), email: email.trim() }),
                    (pw) => setTempPassword(pw),
                    () => { setName(''); setEmail(''); setRole('TEACHER'); },
                  )}>{busy ? 'Creating...' : 'Create account'}</button>
              </div>
            </div>
          )}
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

      {deactivateTarget && (
        <Modal title={`Deactivate - ${deactivateTarget.name}`} onClose={() => setDeactivateTarget(null)}>
          <div>
            <p>Deactivate <strong>{deactivateTarget.name}</strong> ({deactivateTarget.email})? They immediately lose
            access to the school app and its data, even on devices already signed in. Their records stay in place.</p>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setDeactivateTarget(null)}>Cancel</button>
              <button className="btn" disabled={busy}
                onClick={() => run(() => api.adminSetActive(deactivateTarget.id, false), () => {}, () => setDeactivateTarget(null))}>{busy ? 'Deactivating...' : 'Deactivate'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
