import { useState } from 'react';
import * as api from '../api';
import type { RecordRevision } from '../types';
import { Empty, ErrorBox, Field, Modal, Spinner, useAsync } from './ui';

// Confirmation with a typed reason. The reason is stored with the change.
export function ReasonDialog({ title, body, confirmLabel, danger = true, requireReason = true, busy, error, onConfirm, onClose }: {
  title: string; body: React.ReactNode; confirmLabel: string; danger?: boolean; requireReason?: boolean;
  busy: boolean; error: string | null; onConfirm: (reason: string) => void; onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const ok = !requireReason || reason.trim().length >= 3;
  return (
    <Modal title={title} onClose={onClose}>
      <ErrorBox message={error} />
      <div>{body}</div>
      <Field label={requireReason ? 'Reason (required, kept in the history)' : 'Reason (optional)'}>
        <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className={danger ? 'btn danger' : 'btn primary'} disabled={busy || !ok} onClick={() => onConfirm(reason.trim())}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Modal>
  );
}

const money = (v: unknown) => (typeof v === 'number' ? `₹${(v / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : String(v));

function changes(r: RecordRevision): string[] {
  const before = r.before ?? {}, after = r.after ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !['lastEditedAt', 'lastEditedBy', 'updated'].includes(k));
  return keys
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => {
      const fmt = (v: unknown) => (v === undefined || v === null ? '(none)' : k === 'amountPaise' ? money(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
      return `${k}: ${fmt(before[k])} → ${fmt(after[k])}`;
    });
}

// Who changed what, when, and why. Reads record_revisions (staff only, same school and session).
export function RevisionHistory({ ctx, table, recordId, title, onClose }: { ctx: api.Ctx; table: string; recordId: string; title: string; onClose: () => void }) {
  const rows = useAsync(() => api.listRevisions(ctx, table, recordId), [table, recordId]);
  return (
    <Modal title={`History: ${title}`} onClose={onClose} wide>
      {rows.loading ? <Spinner /> : rows.error ? <ErrorBox message={rows.error} /> : (rows.data ?? []).length === 0 ? <Empty>No recorded changes yet.</Empty> : (
        <table className="data">
          <thead><tr><th>When</th><th>Action</th><th>Change</th><th>Reason</th></tr></thead>
          <tbody>
            {(rows.data ?? []).map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{new Date(r.created_at).toLocaleString()}</td>
                <td>{r.action}</td>
                <td style={{ fontSize: 12 }}>{changes(r).map((c) => <div key={c}>{c}</div>)}{changes(r).length === 0 && <span className="muted">-</span>}</td>
                <td>{r.reason || <span className="muted">-</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="actions"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

// Shown once after an account is created or a password is reset.
export function TempPasswordNotice({ password, onDone }: { password: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="muted" style={{ fontSize: 13 }}>
        Share this temporary password with the person directly. It is shown once and cannot be recovered later; if it is lost, reset the password again.
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0' }}>
        <code style={{ fontSize: 16, padding: '8px 12px', background: '#f3f4f6', borderRadius: 6 }}>{password}</code>
        <button className="btn" onClick={() => { navigator.clipboard?.writeText(password).then(() => setCopied(true)).catch(() => setCopied(false)); }}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <div className="actions"><button className="btn primary" onClick={onDone}>Done</button></div>
    </div>
  );
}
