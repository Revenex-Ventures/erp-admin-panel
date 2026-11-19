import { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { FeeRecord } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, rupees, useAsync } from '../components/ui';

function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

interface CollectForm {
  amount: string;
  method: 'CASH' | 'CHEQUE';
  chequeNo: string;
  bank: string;
  chequeDate: string;
  note: string;
}

export default function CounterBilling() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [reloadKey, setReloadKey] = useState(0);
  const fees = useAsync(() => api.listFeeRecords(ctx), [ctx.schoolId, ctx.sessionId, reloadKey]);
  const receipts = useAsync(() => api.listOfflineReceipts(ctx), [ctx.schoolId, ctx.sessionId, reloadKey]);
  const [query, setQuery] = useState('');
  const [collecting, setCollecting] = useState<FeeRecord | null>(null);
  const [clientId, setClientId] = useState('');
  const [form, setForm] = useState<CollectForm>({ amount: '', method: 'CASH', chequeNo: '', bank: '', chequeDate: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [issued, setIssued] = useState<api.CounterReceiptResult | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (fees.data ?? []).filter((f) => {
      if (!q) return true;
      return f.payload.studentName?.toLowerCase().includes(q) || f.id.toLowerCase().includes(q);
    });
    return list.slice().sort((a, b) => {
      const da = (a.payload.totalFee ?? 0) - (a.payload.paidAmount ?? 0);
      const db = (b.payload.totalFee ?? 0) - (b.payload.paidAmount ?? 0);
      return db - da;
    });
  }, [fees.data, query]);

  if (fees.loading || receipts.loading) return <Spinner />;
  if (fees.error || !fees.data) return <ErrorBox message={fees.error ?? 'Failed to load fee records'} />;
  if (receipts.error || !receipts.data) return <ErrorBox message={receipts.error ?? 'Failed to load counter receipts'} />;

  const feeById = new Map(fees.data.map((f) => [f.id, f]));

  function openCollect(f: FeeRecord) {
    const due = (f.payload.totalFee ?? 0) - (f.payload.paidAmount ?? 0);
    setCollecting(f);
    setClientId(crypto.randomUUID());
    setIssued(null);
    setActionError(null);
    setForm({ amount: due > 0 ? String(due / 100) : '', method: 'CASH', chequeNo: '', bank: '', chequeDate: '', note: '' });
  }

  async function settle(r: api.OfflineReceipt, outcome: 'CLEARED' | 'BOUNCED') {
    setBusy(true);
    setActionError(null);
    try {
      await api.clearOfflinePayment(r.id, outcome);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!collecting) return;
    const paise = Math.round((parseFloat(form.amount) || 0) * 100);
    setBusy(true);
    setActionError(null);
    try {
      const result = await api.recordOfflinePayment(
        collecting.id,
        paise,
        form.method,
        form.method === 'CHEQUE' ? { number: form.chequeNo.trim(), bank: form.bank.trim(), date: form.chequeDate } : null,
        form.note.trim(),
        clientId,
      );
      setIssued(result);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Office counter collection. Cash receipts update the fee ledger right away; a cheque is marked pending and reduces the balance only after it clears.
        </div>
        <div className="spacer" />
        <Field inline label="Search"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Student name" /></Field>
      </div>

      <Card title={`Balances (${rows.length})`}>
        {rows.length === 0 ? <Empty>No fee records.</Empty> : (
          <table className="data">
            <thead><tr><th>Student</th><th className="col-min">Class</th><th className="col-min" style={{ textAlign: 'right' }}>Total</th><th className="col-min" style={{ textAlign: 'right' }}>Paid</th><th style={{ textAlign: 'right' }}>Balance</th><th className="col-min">Status</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {rows.map((f) => {
                const due = (f.payload.totalFee ?? 0) - (f.payload.paidAmount ?? 0);
                return (
                  <tr key={f.id}>
                    <td>{f.payload.studentName}</td>
                    <td className="col-min muted">{f.payload.classGrade} {f.payload.division}</td>
                    <td className="col-min" style={{ textAlign: 'right' }}>{rupees(f.payload.totalFee)}</td>
                    <td className="col-min" style={{ textAlign: 'right' }}>{rupees(f.payload.paidAmount)}</td>
                    <td style={{ textAlign: 'right' }}>{rupees(due)}</td>
                    <td className="col-min"><Pill tone={f.payload.status === 'PAID' ? 'ok' : due > 0 && (f.payload.paidAmount ?? 0) > 0 ? 'warn' : 'neutral'}>{f.payload.status}</Pill></td>
                    <td className="sticky-action" style={{ textAlign: 'right' }}>
                      <button className="btn" disabled={due <= 0} onClick={() => openCollect(f)}>Collect</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card title={`Counter receipts (${receipts.data.length})`}>
        {receipts.data.length === 0 ? <Empty>No counter payments recorded this session.</Empty> : (
          <table className="data receipts">
            <thead><tr><th>Receipt no</th><th className="col-min">Student</th><th className="col-min">Date</th><th className="col-min">Method</th><th style={{ textAlign: 'right' }}>Amount</th><th className="col-min">Status</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {receipts.data.map((r) => (
                <tr key={r.id}>
                  <td className="rcpt-no" data-label="Receipt">{r.receipt_no}</td>
                  <td className="col-min">{feeById.get(r.fee_id)?.payload.studentName ?? r.fee_id}</td>
                  <td className="col-min muted">{fmtDate(r.created_at)}</td>
                  <td className="col-min">{r.method === 'CASH' ? 'Cash' : `Cheque ${r.cheque?.number ?? ''}`}</td>
                  <td className="amt" style={{ textAlign: 'right' }}>{rupees(r.amount)}</td>
                  <td className="col-min">
                    <Pill tone={r.status === 'CLEARED' ? 'ok' : r.status === 'PENDING_CLEARANCE' ? 'warn' : 'bad'}>
                      {r.status === 'PENDING_CLEARANCE' ? 'Pending clearance' : r.status === 'CLEARED' ? 'Cleared' : 'Bounced'}
                    </Pill>
                  </td>
                  <td className="sticky-action" style={{ textAlign: 'right' }}>
                    {r.status === 'PENDING_CLEARANCE' && (
                      <span style={{ display: 'inline-flex', gap: 6 }}>
                        <button className="btn" disabled={busy} onClick={() => settle(r, 'CLEARED')}>Mark cleared</button>
                        <button className="btn" disabled={busy} onClick={() => settle(r, 'BOUNCED')}>Bounced</button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {collecting && (
        <Modal title={`Collect payment - ${collecting.payload.studentName}`} onClose={() => setCollecting(null)}>
          {issued ? (
            <div>
              <p><strong>Receipt {issued.receipt_no}</strong> issued for {rupees(issued.amount)} ({issued.method === 'CASH' ? 'Cash' : 'Cheque'}).</p>
              {issued.status === 'PENDING_CLEARANCE' ? (
                <p className="muted">Cheque pending clearance. The balance reduces only when it is marked cleared below.</p>
              ) : (
                <p className="muted">Paid so far {rupees(issued.paid)}. Balance remaining {rupees(issued.balance)}.</p>
              )}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn primary" onClick={() => setCollecting(null)}>Done</button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit}>
              <Field label="Amount (₹)">
                <input type="number" min="0.01" step="0.01" required value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </Field>
              <Field label="Method">
                <div style={{ display: 'flex', gap: 12 }}>
                  <label><input type="radio" name="method" checked={form.method === 'CASH'} onChange={() => setForm({ ...form, method: 'CASH' })} /> Cash</label>
                  <label><input type="radio" name="method" checked={form.method === 'CHEQUE'} onChange={() => setForm({ ...form, method: 'CHEQUE' })} /> Cheque</label>
                </div>
              </Field>
              {form.method === 'CHEQUE' && (
                <>
                  <Field label="Cheque number">
                    <input required pattern="[0-9]{6}" title="6-digit cheque number" value={form.chequeNo}
                      onChange={(e) => setForm({ ...form, chequeNo: e.target.value })} />
                  </Field>
                  <Field label="Bank">
                    <input required minLength={2} value={form.bank}
                      onChange={(e) => setForm({ ...form, bank: e.target.value })} />
                  </Field>
                  <Field label="Cheque date">
                    <input required type="date" value={form.chequeDate}
                      onChange={(e) => setForm({ ...form, chequeDate: e.target.value })} />
                  </Field>
                </>
              )}
              <Field label="Note (optional)">
                <input maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </Field>
              {actionError && <ErrorBox message={actionError} />}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setCollecting(null)}>Cancel</button>
                <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Recording…' : 'Record payment'}</button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
