import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { FeeRecord } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Pill, Spinner, Stat, rupees, statusTone, useAsync } from '../components/ui';
import { downloadCsv } from '../lib/csv';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;

export default function Fees({ readOnly = false }: { readOnly?: boolean }) {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [statusFilter, setStatusFilter] = useState('');
  const list = usePaged<FeeRecord>((page, search) => api.listPage<FeeRecord>('fee_records', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['payload->>studentName'],
    eq: statusFilter ? { 'payload->>status': statusFilter } : undefined, order: { column: 'payload->>studentName' },
  }), [ctx.schoolId, ctx.sessionId, statusFilter], PAGE);
  const totals = useAsync(() => api.feeTotals(), [ctx.schoolId, ctx.sessionId]);
  const data = list.data ? list.rows : null;
  const loading = list.loading && !list.data;
  const error = list.data ? null : list.error;
  const reload = () => { list.reload(); totals.reload(); };
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<FeeRecord | null>(null);
  const [form, setForm] = useState({ tuition: '', exam: '', transport: '', labLibrary: '', discount: '', dueDate: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const filtered = data;
  const totalBilled = totals.data?.billed ?? 0;
  const totalCollected = totals.data?.collected ?? 0;

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      const p = editing.payload;
      const tuition = Math.round((parseFloat(form.tuition) || 0) * 100);
      const exam = Math.round((parseFloat(form.exam) || 0) * 100);
      const transport = Math.round((parseFloat(form.transport) || 0) * 100);
      const labLibrary = Math.round((parseFloat(form.labLibrary) || 0) * 100);
      const discount = Math.round((parseFloat(form.discount) || 0) * 100);
      const paid = p.paidAmount ?? 0;
      if (tuition + exam + transport + labLibrary - discount < paid) throw new Error(`This student has already paid ${rupees(paid)}; the new total cannot go below what is paid.`);
      const totalFee = tuition + exam + transport + labLibrary - discount;
      // paidAmount and transactions are intentionally carried over untouched; the
      // protect_fee_payments trigger rejects any attempt to change them here, and
      // the totals guard on fee_records rejects any total below the paid amount.
      const status = paid >= totalFee && totalFee > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
      await api.updateFeeRecord(editing, {
        ...p,
        tuitionFee: tuition, examFee: exam, transportFee: transport, labLibraryFee: labLibrary,
        discountScholarship: discount, totalFee, dueDate: form.dueDate || p.dueDate, status,
      });
      setNotice('Fee structure updated.');
      setEditing(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="stat-grid">
        <Stat k="Billed" v={totals.data ? rupees(totalBilled) : '…'} s={totals.data ? `${totals.data.records} fee records` : undefined} />
        <Stat k="Collected" v={totals.data ? rupees(totalCollected) : '…'} />
        <Stat k="Outstanding" v={totals.data ? rupees(Math.max(0, totalBilled - totalCollected)) : '…'} />
      </div>

      {!readOnly && <div className="note-box">
        Online payments arrive from the school app's payment flow; cash and cheque collections
        are recorded under Voucher / Counter Billing (cheques count once cleared). This page
        edits the fee structure (heads, discounts, due dates); it never records or edits payments.
      </div>}

      <div className="toolbar">
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Student name" /></Field>
        <Field inline label="Status">
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); list.setPage(0); }}>
            <option value="">All</option><option>PENDING</option><option>PARTIAL</option><option>PAID</option>
          </select>
        </Field>
        {readOnly && <button className="btn" disabled={list.loading || !!list.error || !filtered.length} onClick={() =>
          downloadCsv('fee-balances.csv', ['Student', 'Class', 'Billed (INR)', 'Paid (INR)', 'Due (INR)', 'Due date', 'Status'],
            filtered.map(({ payload: fee }) => [fee.studentName, `${fee.classGrade}-${fee.division}`,
              (fee.totalFee / 100).toFixed(2), (fee.paidAmount / 100).toFixed(2),
              (Math.max(0, fee.totalFee - fee.paidAmount) / 100).toFixed(2), fee.dueDate, fee.status]))}>
          Export this page
        </button>}
      </div>

      {totals.error && <ErrorBox message={`Totals unavailable: ${totals.error}`} />}
      {notice && <p className="hint" role="status">{notice}</p>}
      <Card title={`Fee records (${list.total})`}>
        {filtered.length === 0 ? <Empty>No fee records match.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Student</th><th>Class</th><th>Total</th><th>Paid</th><th>Due</th><th>Due date</th><th>Status</th>{!readOnly && <th>Actions</th>}</tr></thead>
            <tbody>
              {filtered.map((f) => {
                const due = Math.max(0, f.payload.totalFee - f.payload.paidAmount);
                return (
                  <tr key={f.id}>
                    <td>{f.payload.studentName}</td>
                    <td data-label="Class">{f.payload.classGrade}-{f.payload.division}</td>
                    <td data-label="Total">{rupees(f.payload.totalFee)}</td>
                    <td data-label="Paid">{rupees(f.payload.paidAmount)}</td>
                    <td data-label="Due">{rupees(due)}</td>
                    <td data-label="Due date">{f.payload.dueDate}</td>
                    <td data-label="Status"><Pill tone={statusTone(f.payload.status)}>{f.payload.status}</Pill></td>
                    {!readOnly && <td className="right">
                      <button className="btn small" onClick={() => {
                        setEditing(f);
                        setForm({
                          tuition: String((f.payload.tuitionFee ?? 0) / 100),
                          exam: String((f.payload.examFee ?? 0) / 100),
                          transport: String((f.payload.transportFee ?? 0) / 100),
                          labLibrary: String((f.payload.labLibraryFee ?? 0) / 100),
                          discount: String((f.payload.discountScholarship ?? 0) / 100),
                          dueDate: f.payload.dueDate ?? '',
                        });
                        setActionError(null);
                      }}>Adjust</button>
                    </td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {filtered.length > 0 && <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />}
      </Card>

      {!readOnly && editing && (
        <Modal title={`Adjust fee structure - ${editing.payload.studentName}`} onClose={() => setEditing(null)}>
          <form onSubmit={submitEdit}>
            <ErrorBox message={actionError} />
            <div className="grid-2">
              <Field label="Tuition (₹)"><input type="number" min="0" step="0.01" value={form.tuition} onChange={(e) => setForm({ ...form, tuition: e.target.value })} /></Field>
              <Field label="Exam (₹)"><input type="number" min="0" step="0.01" value={form.exam} onChange={(e) => setForm({ ...form, exam: e.target.value })} /></Field>
              <Field label="Transport (₹)"><input type="number" min="0" step="0.01" value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })} /></Field>
              <Field label="Lab & library (₹)"><input type="number" min="0" step="0.01" value={form.labLibrary} onChange={(e) => setForm({ ...form, labLibrary: e.target.value })} /></Field>
              <Field label="Discount / scholarship (₹)"><input type="number" min="0" step="0.01" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></Field>
              <Field label="Due date"><input value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} placeholder="30 Nov 2026" /></Field>
            </div>
            <div className="muted" style={{ fontSize: 12.5 }}>
              Paid so far: {rupees(editing.payload.paidAmount)}. Payment history cannot be changed from this panel.
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
