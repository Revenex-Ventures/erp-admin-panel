import { useState, type FormEvent } from 'react';
import * as api from '../api';
import type { AdminAccountResult, PrincipalRecoveryCase, Profile } from '../types';
import { Empty, ErrorBox, Field, Modal, Spinner, useAsync } from './ui';

const STATE_LABEL = {
  PENDING: 'Awaiting approval',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
  APPLYING: 'Removal in progress or awaiting retry',
  COMPLETE: 'Authenticator reset complete',
};

export default function PrincipalRecovery({ profiles, actorId, onClose }: {
  profiles: Profile[];
  actorId: string;
  onClose: () => void;
}) {
  const cases = useAsync(async () => {
    const response = await api.listPrincipalRecoveryCases();
    if (!response.ok) throw new Error(response.error ?? 'Recovery cases could not be loaded.');
    return response;
  }, [actorId]);
  const [target, setTarget] = useState('');
  const [reference, setReference] = useState('');
  const [verifiesIdentity, setVerifiesIdentity] = useState(false);
  const [decision, setDecision] = useState<{ row: PrincipalRecoveryCase; approve: boolean } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const eligible = profiles.filter((profile) => profile.role === 'PRINCIPAL' && !profile.deactivated_at);
  const nameFor = (id: string) => profiles.find((profile) => profile.id === id)?.name ?? 'Unavailable account';

  async function submit(action: () => Promise<AdminAccountResult>, success: string) {
    if (busy) return false;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? 'The recovery action was not confirmed.');
        return false;
      }
      setStatus(result.state === 'EXPIRED' ? 'This recovery case expired.' : success);
      return true;
    } catch {
      setError('The recovery action was not confirmed. Refresh cases before retrying.');
      return false;
    } finally {
      cases.reload();
      setBusy(false);
    }
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    if (await submit(() => api.startPrincipalRecovery(target, reference.trim()), 'Recovery case opened for independent approval.')) {
      setTarget('');
      setReference('');
      setVerifiesIdentity(false);
    }
  }

  function confirm(row: PrincipalRecoveryCase, approve: boolean) {
    setAcknowledged(false);
    setDecision({ row, approve });
  }

  return (
    <Modal title="Principal MFA recovery" onClose={() => { if (!busy) onClose(); }} wide>
      <p>Use this procedure after verifying the Principal’s identity through the school’s approved process. Enter a case reference without identity documents or personal details.</p>
      <ErrorBox message={error ?? cases.error} />
      {status && <p role="status">{status}</p>}
      {cases.loading && <Spinner />}
      {cases.data?.authority === 'VERIFY' && (
        <form onSubmit={start}>
          <Field label="Principal">
            <select value={target} onChange={(event) => setTarget(event.target.value)} required>
              <option value="">Choose a Principal</option>
              {eligible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="Identity verification reference">
            <input value={reference} onChange={(event) => setReference(event.target.value)}
              pattern="[A-Za-z0-9_\-]{6,60}" minLength={6} maxLength={60} required />
          </Field>
          <label><input type="checkbox" checked={verifiesIdentity} onChange={(event) => setVerifiesIdentity(event.target.checked)} />
            I verified the Principal’s identity through the school’s approved process.</label>
          <div className="modal-actions">
            <button className="btn primary" disabled={busy || !verifiesIdentity || !target}>Open recovery case</button>
          </div>
        </form>
      )}
      {cases.data && (
        <>
          <button className="btn secondary" type="button" disabled={busy || cases.loading} onClick={cases.reload}>Refresh cases</button>
          {cases.data.cases?.length ? (
            <table className="data stack-mobile">
              <thead><tr><th>Principal</th><th>Verification reference</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>{cases.data.cases.map((row) => (
                <tr key={row.id}>
                  <td data-label="Principal">{nameFor(row.target_id)}</td>
                  <td data-label="Verification reference">{row.evidence_ref}</td>
                  <td data-label="Status">{STATE_LABEL[row.state]}</td>
                  <td data-label="Action">
                    {cases.data?.authority === 'APPROVE' && row.verifier_id !== actorId && (
                      row.state === 'PENDING' ? (
                        <>
                          <button className="btn small" disabled={busy} onClick={() => confirm(row, true)}>Approve reset</button>
                          <button className="btn small secondary" disabled={busy} onClick={() => confirm(row, false)}>Reject</button>
                        </>
                      ) : row.state === 'APPLYING' && row.approver_id === actorId ? (
                        <button className="btn small" disabled={busy} onClick={() => confirm(row, true)}>Retry removal</button>
                      ) : null
                    )}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          ) : <Empty>No recovery cases are recorded for this session.</Empty>}
        </>
      )}
      {decision && (
        <div className="note-box">
          <p>{decision.approve
            ? `Approve authenticator removal for ${nameFor(decision.row.target_id)}? The Principal will need a fresh authenticator sign-in.`
            : `Reject the recovery case for ${nameFor(decision.row.target_id)}?`}</p>
          {decision.approve && (
            <label><input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
              I independently reviewed the identity verification record and authorize the reset.</label>
          )}
          <div className="modal-actions">
            <button className="btn secondary" disabled={busy} onClick={() => setDecision(null)}>Cancel</button>
            <button className="btn primary" disabled={busy || (decision.approve && !acknowledged)} onClick={async () => {
              if (await submit(
                () => api.decidePrincipalRecovery(decision.row.id, decision.approve),
                decision.approve ? 'Authenticator reset completed.' : 'Recovery case rejected.',
              )) setDecision(null);
            }}>{decision.approve ? 'Confirm reset' : 'Confirm rejection'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
