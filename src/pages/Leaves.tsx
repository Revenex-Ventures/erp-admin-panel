import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { LeaveRequest } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, statusTone, useAsync } from '../components/ui';

export default function Leaves() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listLeaves(ctx), [ctx.schoolId, ctx.sessionId]);

  const [tab, setTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [reviewing, setReviewing] = useState<LeaveRequest | null>(null);
  const [remark, setRemark] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const canReview = profile!.role === 'PRINCIPAL' || profile!.role === 'ADMIN';
  const shown = data.filter((l) => l.payload.status === tab);
  const counts = {
    PENDING: data.filter((l) => l.payload.status === 'PENDING').length,
    APPROVED: data.filter((l) => l.payload.status === 'APPROVED').length,
    REJECTED: data.filter((l) => l.payload.status === 'REJECTED').length,
  };

  async function decide(status: 'APPROVED' | 'REJECTED') {
    if (!reviewing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.reviewLeave(reviewing.id, status, remark.trim());
      setReviewing(null);
      setRemark('');
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="tabs">
        {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((s) => (
          <button key={s} className={tab === s ? 'active' : ''} onClick={() => setTab(s)}>
            {s.charAt(0) + s.slice(1).toLowerCase()} ({counts[s]})
          </button>
        ))}
      </div>
      <ErrorBox message={actionError} />
      {!canReview && <div className="note-box">Only Principal and Admin accounts can approve or reject leave.</div>}

      <Card>
        {shown.length === 0 ? <Empty>No {tab.toLowerCase()} requests.</Empty> : (
          <table className="data">
            <thead><tr><th>Applicant</th><th>Role</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((l) => (
                <tr key={l.id}>
                  <td>{l.payload.applicantName ?? '-'}</td>
                  <td>{l.payload.applicantRole ?? '-'}</td>
                  <td>{l.payload.leaveType ?? '-'}</td>
                  <td>{l.payload.startDate} → {l.payload.endDate}</td>
                  <td>{l.payload.daysCount ?? '-'}</td>
                  <td style={{ maxWidth: 220 }}>{l.payload.reason}</td>
                  <td><Pill tone={statusTone(l.payload.status)}>{l.payload.status}</Pill></td>
                  <td className="right">
                    {tab === 'PENDING' && canReview && (
                      <button className="btn small" onClick={() => { setReviewing(l); setRemark(''); setActionError(null); }}>Review</button>
                    )}
                    {l.payload.approverRemark && tab !== 'PENDING' && (
                      <span className="muted" style={{ fontSize: 12 }}>{l.payload.approverRemark}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {reviewing && (
        <Modal title={`Review leave - ${reviewing.payload.applicantName ?? ''}`} onClose={() => setReviewing(null)}>
          <ErrorBox message={actionError} />
          <p>
            <strong>{reviewing.payload.leaveType}</strong> · {reviewing.payload.startDate} → {reviewing.payload.endDate}
            {reviewing.payload.daysCount ? ` · ${reviewing.payload.daysCount} day(s)` : ''}
          </p>
          <p className="muted">{reviewing.payload.reason}</p>
          <Field label="Remark (optional, sent to the applicant)">
            <textarea rows={2} maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} />
          </Field>
          <div className="actions">
            <button className="btn" onClick={() => setReviewing(null)}>Cancel</button>
            <button className="btn danger" onClick={() => decide('REJECTED')} disabled={busy}>Reject</button>
            <button className="btn primary" onClick={() => decide('APPROVED')} disabled={busy}>{busy ? 'Saving…' : 'Approve'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
