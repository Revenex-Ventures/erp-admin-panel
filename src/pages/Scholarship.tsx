import ScholarshipWorkflow from '../components/ScholarshipWorkflow';
import React, { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { FeeRecord } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Spinner, rupees, useAsync } from '../components/ui';

export default function Scholarship() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listFeeRecords(ctx), [ctx.schoolId, ctx.sessionId]);

  const [procedureEnabled, setProcedureEnabled] = useState<boolean | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<FeeRecord | null>(null);
  const [form, setForm] = useState({ name: '', amount: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? [])
      .filter((f) => !q || f.payload.studentName?.toLowerCase().includes(q) || (f.payload.scholarshipName ?? '').toLowerCase().includes(q))
      .sort((a, b) => (b.payload.discountScholarship ?? 0) - (a.payload.discountScholarship ?? 0));
  }, [data, query]);

  const covered = (data ?? []).filter((f) => (f.payload.discountScholarship ?? 0) > 0);
  const totalDiscount = covered.reduce((s, f) => s + (f.payload.discountScholarship ?? 0), 0);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  function openEdit(f: FeeRecord) {
    setEditing(f);
    setForm({ name: f.payload.scholarshipName ?? '', amount: f.payload.discountScholarship ? String(f.payload.discountScholarship / 100) : '' });
    setActionError(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      const p = editing.payload;
      const name = form.name.trim();
      const discount = Math.round((parseFloat(form.amount) || 0) * 100);
      if (discount > 0 && !name) throw new Error('Name the scholarship (for example Merit or Sibling)');
      const heads = (p.tuitionFee ?? 0) + (p.examFee ?? 0) + (p.transportFee ?? 0) + (p.labLibraryFee ?? 0);
      if (discount > heads) throw new Error('Discount cannot exceed the total fees');
      const paid = p.paidAmount ?? 0;
      if (heads - discount < paid) throw new Error(`This student has already paid ${rupees(paid)}; the discount cannot push the fee total below what is paid.`);
      const totalFee = heads - discount;
      // paidAmount and transactions stay untouched; the payment-field trigger
      // rejects any attempt to change them here, and the totals guard on
      // fee_records rejects any total below the paid amount.
      const status = paid >= totalFee && totalFee > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
      await api.updateFeeRecord(editing, {
        ...p,
        discountScholarship: discount,
        scholarshipName: discount > 0 ? name : '',
        totalFee, status,
      });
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
      <ScholarshipWorkflow ctx={ctx} actorId={profile!.id} fees={data} onAward={reload} onProcedure={setProcedureEnabled} />
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Assign a named discount, such as Merit or Sibling, to a student's fees. The fee record updates right away, and a discount can never push the total below what the student has already paid.
        </div>
        <div className="spacer" />
        <Field inline label="Search">
          <input placeholder="Student or scholarship" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Field>
      </div>

      <div className="stat-grid">
        <div className="stat"><div className="k">Students covered</div><div className="v">{covered.length}</div></div>
        <div className="stat"><div className="k">Total discount this session</div><div className="v">{rupees(totalDiscount)}</div></div>
      </div>

      <Card title={`Students (${rows.length})`}>
        {rows.length === 0 ? <Empty>No students match.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Student</th><th className="col-min">Class</th><th>Scholarship</th><th style={{ textAlign: 'right' }}>Discount</th><th className="col-min" style={{ textAlign: 'right' }}>Net fees</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id}>
                  <td>{f.payload.studentName}</td>
                  <td className="col-min muted" data-label="Class">{f.payload.classGrade} {f.payload.division}</td>
                  <td data-label="Scholarship">{(f.payload.discountScholarship ?? 0) > 0 ? (f.payload.scholarshipName || <span className="muted">Unnamed</span>) : <span className="muted">None</span>}</td>
                  <td className="amt" data-label="Discount" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rupees(f.payload.discountScholarship ?? 0)}</td>
                  <td className="col-min" data-label="Net fees" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rupees(f.payload.totalFee)}</td>
                  <td className="sticky-action"><button className="btn" disabled={procedureEnabled !== false} onClick={() => openEdit(f)}>{(f.payload.discountScholarship ?? 0) > 0 ? 'Edit' : 'Assign'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {editing && (
        <Modal title={`Scholarship: ${editing.payload.studentName}`} onClose={() => setEditing(null)}>
          <form onSubmit={save}>
            <div className="form-grid">
              <Field label="Scholarship name">
                <input maxLength={80} placeholder="Merit, Sibling, Staff Ward…" value={form.name} list="scholarship-names" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <datalist id="scholarship-names">
                  <option value="Merit Scholarship" />
                  <option value="Sibling Discount" />
                  <option value="Staff Ward Concession" />
                  <option value="Sports Scholarship" />
                </datalist>
              <Field label="Discount (₹)"><input type="number" min="0" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            </div>
            <p className="hint">Save with an amount of 0 to remove the discount.</p>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
