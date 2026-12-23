import { useRef, useState, type FormEvent } from 'react';
import * as api from '../api';
import type { FeeReceipt } from '../types';
import { Empty, ErrorBox, Field, Modal, Pill, Spinner, rupees, useAsync } from './ui';

const PAGE_SIZE = 20;

export default function ReceiptRefunds({ ctx, receipt, actorId, readOnly = false, onClose }: {
  ctx: api.Ctx;
  receipt: FeeReceipt;
  actorId: string;
  readOnly?: boolean;
  onClose: () => void;
}) {
  const [page, setPage] = useState(0);
  const history = useAsync(() => api.listReceiptRefunds(ctx, receipt.id, page, PAGE_SIZE),
    [ctx.schoolId, ctx.sessionId, receipt.id, page]);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [decision, setDecision] = useState<{ refund: api.FeeRefund; action: 'approve' | 'reject' | 'execute' } | null>(null);
  const [pending, setPending] = useState<{ amount: number; reason: string; id: string } | null>(null);

  async function run(action: () => Promise<void>, success: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await action();
      setMessage(success);
    } catch (problem) {
      setError(problem && typeof problem === 'object' && 'message' in problem
        ? String(problem.message) : 'The refund action could not be confirmed.');
    } finally {
      history.reload();
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
    const paise = parts ? Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0')) : 0;
    const note = reason.trim();
    if (!Number.isSafeInteger(paise) || paise < 1 || paise > receipt.amount || note.length < 5 || note.length > 300) {
      setError('Enter a valid amount in rupees and a reason of 5 to 300 characters.');
      return;
    }
    const attempt = pending ?? { amount: paise, reason: note, id: crypto.randomUUID() };
    if (attempt.amount !== paise || attempt.reason !== note) {
      setError('A previous request is unconfirmed. Retry the original amount and reason, or check the history before starting a different request.');
      return;
    }
    setPending(attempt);
    await run(async () => {
      await api.requestFeeRefund(receipt.id, paise, note, attempt.id);
      setPending(null);
      setAmount('');
      setReason('');
      setPage(0);
    }, 'Refund requested. A different administrator must review it.');
  }

  return (
    <Modal title={`${readOnly ? 'Refunds' : 'TEST refunds'} · ${receipt.receipt_no}`} onClose={() => { if (!busy) onClose(); }} wide>
      <p>Captured amount {rupees(receipt.amount)}. A processed refund reverses payment credit and reopens the fee balance.</p>
      {readOnly && <p className="muted">Refund history is read-only for this role.</p>}
      {error && <ErrorBox message={error} />}
      {message && <p role="status">{message}</p>}
      {!readOnly && <form onSubmit={request}>
        <Field label="Refund amount (INR)">
          <input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} required disabled={busy} />
        </Field>
        <Field label="Reason for refund">
          <textarea value={reason} onChange={event => setReason(event.target.value)} minLength={5} maxLength={300} required disabled={busy} />
        </Field>
        <button className="btn primary" disabled={busy || !!history.error || history.loading}>Request refund</button>
        {pending && !busy && (
          <button type="button" className="btn" onClick={() => {
            setPending(null);
            setError('');
            setMessage('Check the latest refund history before entering a new request.');
            setPage(0);
            history.reload();
          }}>Clear unconfirmed request</button>
        )}
      </form>}
      <h3>Refund history</h3>
      {history.error && <ErrorBox message={history.error} />}
      {history.loading && <Spinner />}
      {!history.loading && !history.error && (
        history.data?.length ? (
          <table className="data stack-mobile">
            <thead><tr><th>Amount and reference</th><th>Reason</th><th>Status</th>{!readOnly && <th>Actions</th>}</tr></thead>
            <tbody>{history.data.map(refund => (
              <tr key={refund.id}>
                <td data-label="Amount and reference">{rupees(refund.amount)}<br /><small>{refund.id}</small></td>
                <td data-label="Reason">{refund.reason}</td>
                <td data-label="Status"><Pill tone={refund.status === 'PROCESSED' ? 'ok' : 'neutral'}>{refund.status}</Pill></td>
                {!readOnly && <td data-label="Actions">
                  {refund.status === 'REQUESTED' && (refund.requested_by === actorId
                    ? <span>Awaiting another administrator</span>
                    : <>
                        <button className="btn small" disabled={busy} onClick={() => setDecision({ refund, action: 'approve' })}>Approve</button>
                        <button className="btn small" disabled={busy} onClick={() => setDecision({ refund, action: 'reject' })}>Reject</button>
                      </>)}
                  {(refund.status === 'APPROVED' || refund.status === 'SUBMITTING') &&
                    <button className="btn small" disabled={busy} onClick={() => setDecision({ refund, action: 'execute' })}>
                      {refund.status === 'SUBMITTING' ? 'Retry submission' : 'Submit TEST refund'}
                    </button>}
                  {refund.status === 'PENDING' &&
                    <button className="btn small" disabled={busy} onClick={() =>
                      void run(() => api.runFeeRefund(refund.id, 'status'), 'Provider status refreshed.')}>Refresh provider status</button>}
                </td>}
              </tr>
            ))}</tbody>
          </table>
        ) : <Empty>{page ? 'No more refund requests.' : 'No refund requests for this receipt.'}</Empty>
      )}
      <div className="toolbar">
        <button className="btn small" disabled={page === 0 || history.loading || busy} onClick={() => setPage(page - 1)}>Previous</button>
        <button className="btn small" disabled={history.data?.length !== PAGE_SIZE || history.loading || busy} onClick={() => setPage(page + 1)}>Next</button>
        <button className="btn small" disabled={history.loading || busy} onClick={history.reload}>Refresh history</button>
      </div>
      {decision && (
        <div role="group" aria-label="Confirm refund action">
          <p>Confirm {decision.action === 'execute' ? 'submission of' : decision.action === 'approve' ? 'approval of' : 'rejection of'} the {rupees(decision.refund.amount)} TEST refund.</p>
          <button className="btn" disabled={busy} onClick={() => setDecision(null)}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={() => {
            setDecision(null);
            void run(
              () => decision.action === 'execute'
                ? api.runFeeRefund(decision.refund.id, 'execute')
                : api.reviewFeeRefund(decision.refund.id, decision.action === 'approve'),
              decision.action === 'execute' ? 'Provider response received. See the current refund status below.' : 'Review recorded.',
            );
          }}>Confirm</button>
        </div>
      )}
    </Modal>
  );
}
