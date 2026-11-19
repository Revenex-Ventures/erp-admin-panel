import React, { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Expense, ExpenseCategory } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, Stat, rupees, useAsync } from '../components/ui';

const CATEGORIES: ExpenseCategory[] = ['SUPPLIES', 'REPAIRS', 'UTILITIES', 'SALARY', 'TRANSPORT', 'EVENTS', 'OTHER'];

function todayISO(): string { return new Date().toLocaleDateString('en-CA'); }

function catTone(c: ExpenseCategory): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (c === 'REPAIRS') return 'warn';
  if (c === 'SUPPLIES') return 'ok';
  return 'neutral';
}

export default function Expense() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listExpenses(ctx), [ctx.schoolId, ctx.sessionId]);

  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ date: todayISO(), category: 'SUPPLIES' as ExpenseCategory, paidTo: '', amount: '', note: '' });
  const [removing, setRemoving] = useState<Expense | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sorted = useMemo(() => (data ?? []).slice().sort((a, b) => (b.payload.date || '').localeCompare(a.payload.date || '')), [data]);
  const thisMonth = todayISO().slice(0, 7);
  const monthTotal = sorted.filter((e) => (e.payload.date || '').startsWith(thisMonth)).reduce((s, e) => s + (e.payload.amountPaise || 0), 0);
  const sessionTotal = sorted.reduce((s, e) => s + (e.payload.amountPaise || 0), 0);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load expenses'} />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      const paise = Math.round((parseFloat(form.amount) || 0) * 100);
      if (paise <= 0) throw new Error('Enter an amount above zero');
      const id = `exp_${Date.now().toString(36)}`;
      await api.addExpense(ctx, {
        id, school_id: ctx.schoolId, session_id: ctx.sessionId,
        payload: {
          id, date: form.date, category: form.category, paidTo: form.paidTo.trim(),
          amountPaise: paise, note: form.note.trim(), recordedBy: profile!.name, recordedAt: new Date().toISOString(),
        },
      });
      setAdding(false);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.removeExpense(ctx, removing.id);
      setRemoving(null);
      reload();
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
          Record school spending such as supplies and repairs. Bookkeeping only: recording here does not pay anyone or move money.
        </div>
        <div className="spacer" />
        <button className="btn primary" onClick={() => { setForm({ date: todayISO(), category: 'SUPPLIES', paidTo: '', amount: '', note: '' }); setActionError(null); setAdding(true); }}>
          Record expense
        </button>
      </div>

      <div className="stat-grid">
        <Stat k="Spent this month" v={rupees(monthTotal)} />
        <Stat k="Spent this session" v={rupees(sessionTotal)} />
        <Stat k="Records" v={String(sorted.length)} />
      </div>

      {actionError && !adding && !removing && <ErrorBox message={actionError} />}

      <Card title={`Expenses (${sorted.length})`}>
        {sorted.length === 0 ? <Empty>No expenses recorded yet.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th className="col-min">Date</th><th>Category</th><th>Paid to</th><th className="col-min">Note</th><th style={{ textAlign: 'right' }}>Amount</th><th className="col-min">Recorded by</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {sorted.map((e) => (
                <tr key={e.id}>
                  <td className="col-min">{e.payload.date}</td>
                  <td><Pill tone={catTone(e.payload.category)}>{e.payload.category}</Pill></td>
                  <td>{e.payload.paidTo}</td>
                  <td className="col-min muted">{e.payload.note || '-'}</td>
                  <td className="amt" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rupees(e.payload.amountPaise)}</td>
                  <td className="col-min muted">{e.payload.recordedBy ?? '-'}</td>
                  <td className="sticky-action"><button className="btn" onClick={() => { setActionError(null); setRemoving(e); }}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {adding && (
        <Modal title="Record expense" onClose={() => setAdding(false)}>
          <form onSubmit={submit}>
            <div className="form-grid">
              <Field label="Date"><input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
              <Field label="Category">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Paid to"><input required maxLength={120} placeholder="Vendor or person" value={form.paidTo} onChange={(e) => setForm({ ...form, paidTo: e.target.value })} /></Field>
              <Field label="Amount (₹)"><input type="number" min="0.01" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
              <Field label="Note (optional)"><input maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</button>
            </div>
          </form>
        </Modal>
      )}

      {removing && (
        <Modal title="Delete expense" onClose={() => setRemoving(null)}>
          <p>Delete the {rupees(removing.payload.amountPaise)} {removing.payload.category.toLowerCase()} expense paid to {removing.payload.paidTo} on {removing.payload.date}? This only removes the bookkeeping record.</p>
          {actionError && <ErrorBox message={actionError} />}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setRemoving(null)}>Cancel</button>
            <button type="button" className="btn primary" disabled={busy} onClick={confirmRemove}>{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
