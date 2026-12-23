import { useEffect, useRef, useState } from 'react';
import * as api from '../api';
import type { FeeRecord } from '../types';
import { Card, Empty, ErrorBox, Field, Spinner, rupees, useAsync } from './ui';

export default function ScholarshipWorkflow({ ctx, actorId, fees, onAward, onProcedure }: {
  ctx: api.Ctx; actorId: string; fees: FeeRecord[]; onAward: () => void; onProcedure: (enabled: boolean) => void;
}) {
  const workflow = useAsync(() => api.scholarshipWorkflow(ctx), [ctx.schoolId, ctx.sessionId]);
  useEffect(() => { if (workflow.data) onProcedure(workflow.data.enabled); }, [workflow.data, onProcedure]);
  const [fee, setFee] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<string | null>(null);

  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(null);
    try { await work(); workflow.reload(); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  async function submit() {
    const paise = Math.round(Number(amount) * 100);
    if (!fee || name.trim().length < 3 || !Number.isSafeInteger(paise) || paise <= 0) {
      setError('Choose a fee record, scholarship name and positive amount.'); return;
    }
    request.current ??= crypto.randomUUID();
    await api.requestScholarship(request.current, fee, name.trim(), paise, reason.trim());
    request.current = null; setName(''); setAmount('');
  }
  function edit(work: () => void) { request.current = null; work(); }
  const ready = !busy && reason.trim().length >= 3;
  if (workflow.loading && !workflow.data) return <Spinner />;
  return <Card title="Scholarship applications" hint="Proposed school procedure. Manual review and an independent approver are required. Awards apply a named fee concession. Existing concessions require a separate combination decision.">
    <ErrorBox message={error ?? workflow.error} />
    <Field label="Scholarship action reason"><input maxLength={500} value={reason} onChange={e => edit(() => setReason(e.target.value))} disabled={busy} /></Field>
    <button className="btn" disabled={!ready || !workflow.data} onClick={() => action(() => api.configureScholarships(!workflow.data!.enabled, reason.trim()))}>
      {workflow.data?.enabled ? 'Disable proposed procedure' : 'Enable proposed procedure'}
    </button>
    {workflow.data?.enabled && <form onSubmit={e => { e.preventDefault(); void action(submit); }}>
      <div className="grid-2">
        <Field label="Scholarship fee record"><select value={fee} disabled={busy} onChange={e => edit(() => setFee(e.target.value))} required>
          <option value="">Choose a student fee record</option>
          {fees.map(f => <option key={f.id} value={f.id}>{f.payload.studentName}</option>)}
        </select></Field>
        <Field label="Application scholarship name"><input value={name} minLength={3} maxLength={120} required disabled={busy} onChange={e => edit(() => setName(e.target.value))} /></Field>
        <Field label="Requested concession (INR)"><input type="number" min="0.01" step="0.01" required value={amount} disabled={busy} onChange={e => edit(() => setAmount(e.target.value))} /></Field>
      </div>
      <button className="btn primary" disabled={!ready}>Submit application</button>
    </form>}
    {!workflow.data?.applications.length ? <Empty>No scholarship applications.</Empty> : <table className="data">
      <thead><tr><th>Student</th><th>Scholarship</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{workflow.data.applications.map(application => <tr key={application.id}>
        <td>{fees.find(f => f.id === application.fee_id)?.payload.studentName ?? application.fee_id}</td>
        <td>{application.name}</td><td>{rupees(application.amount)}</td><td>{application.status}</td>
        <td>{application.requested_by === actorId ? <span>Independent reviewer required</span> : <>
          {application.status === 'SUBMITTED' && <>
            <button className="btn small" disabled={!ready} onClick={() => action(() => api.reviewScholarship(application.id, true, reason.trim()))}>Approve</button>
            <button className="btn small" disabled={!ready} onClick={() => action(() => api.reviewScholarship(application.id, false, reason.trim()))}>Reject</button>
          </>}
          {application.status === 'APPROVED' && <button className="btn small" disabled={!ready || !workflow.data?.enabled} onClick={() => action(async () => { await api.awardScholarship(application.id, reason.trim()); onAward(); })}>Apply approved award</button>}
        </>}</td>
      </tr>)}</tbody>
    </table>}
  </Card>;
}
