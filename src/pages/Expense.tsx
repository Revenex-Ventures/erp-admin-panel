import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Expense, ExpenseCategory } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Pill, Spinner, Stat, rupees, useAsync } from '../components/ui';
import { ReasonDialog, RevisionHistory } from '../components/RecordTools';
import { usePaged } from '../lib/usePaged';

const CATEGORIES: ExpenseCategory[] = ['SUPPLIES', 'REPAIRS', 'UTILITIES', 'SALARY', 'TRANSPORT', 'EVENTS', 'OTHER'];
const PAGE = 25;

function todayISO(): string { return new Date().toLocaleDateString('en-CA'); }

function catTone(c: ExpenseCategory): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (c === 'REPAIRS') return 'warn';
  if (c === 'SUPPLIES') return 'ok';
  return 'neutral';
}

const blank = () => ({ date: todayISO(), category: 'SUPPLIES' as ExpenseCategory, paidTo: '', amount: '', note: '' });

export default function Expense() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [category, setCategory] = useState('');
  const [showVoid, setShowVoid] = useState(false);
  const list = usePaged<Expense>((page, search) => api.listPage<Expense>('expenses', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['payload->>paidTo', 'payload->>note'],
    eq: category ? { 'payload->>category': category } : undefined,
    order: { column: 'payload->>date', ascending: false },
  }), [ctx.schoolId, ctx.sessionId, category], PAGE);
  const totals = useAsync(() => api.expenseTotals(), [ctx.schoolId, ctx.sessionId]);

  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [form, setForm] = useState(blank());
  const [reason, setReason] = useState('');
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const [history, setHistory] = useState<Expense | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (list.loading && !list.data) return <Spinner />;
  if (list.error && !list.data) return <ErrorBox message={list.error} />;

  const rows = list.rows.filter((e) => showVoid || (e.payload.status ?? 'ACTIVE') !== 'VOID');

  function open(e: Expense | 'new') {
    setEditing(e); setActionError(null); setReason('');
    setForm(e === 'new' ? blank() : { date: e.payload.date, category: e.payload.category, paidTo: e.payload.paidTo, amount: String(e.payload.amountPaise / 100), note: e.payload.note ?? '' });
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!editing) return;
    setBusy(true); setActionError(null);
    try {
      const paise = Math.round((parseFloat(form.amount) || 0) * 100);
      if (paise <= 0) throw new Error('Enter an amount above zero');
      await api.saveExpense(editing === 'new' ? null : editing.id,
        { date: form.date, category: form.category, paidTo: form.paidTo.trim(), amountPaise: paise, note: form.note.trim() },
        editing === 'new' ? '' : reason.trim());
      setNotice(editing === 'new' ? 'Expense recorded.' : 'Expense updated. The earlier values are kept in its history.');
      setEditing(null); list.reload(); totals.reload();
    } catch (err) { setActionError((err as Error).message); } finally { setBusy(false); }
  }

  async function confirmVoid(why: string) {
    if (!voiding) return;
    setBusy(true); setActionError(null);
    try {
      await api.voidExpense(voiding.id, why);
      setNotice('Expense voided. It stays in the records, marked void, and no longer counts in totals.');
      setVoiding(null); list.reload(); totals.reload();
    } catch (err) { setActionError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Paid to or note" /></Field>
        <Field inline label="Category">
          <select value={category} onChange={(e) => { setCategory(e.target.value); list.setPage(0); }}>
            <option value="">All</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input type="checkbox" checked={showVoid} onChange={(e) => setShowVoid(e.target.checked)} /> Show voided
        </label>
        <div className="spacer" />
        <button className="btn primary" onClick={() => open('new')}>Record expense</button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        School spending such as supplies and repairs. Bookkeeping only: recording here does not pay anyone. Expenses are never deleted; a mistake is corrected with a reason, or voided.
      </p>

      <div className="stat-grid">
        <Stat k="Spent this month" v={totals.data ? rupees(totals.data.month) : '…'} />
        <Stat k="Spent this session" v={totals.data ? rupees(totals.data.session) : '…'} s={totals.data ? `${totals.data.count} records, ${totals.data.voided} void` : undefined} />
      </div>
      {totals.error && <ErrorBox message={`Totals unavailable: ${totals.error}`} />}
      {notice && <p className="hint" role="status">{notice}</p>}
      {!editing && !voiding && <ErrorBox message={actionError ?? list.error} />}

      <Card title={`Expenses (${list.total})`}>
        {rows.length === 0 ? <Empty>No expenses match.</Empty> : (
          <>
            <table className="data stack-mobile">
              <thead><tr><th className="col-min">Date</th><th>Category</th><th>Paid to</th><th className="col-min">Note</th><th style={{ textAlign: 'right' }}>Amount</th><th className="col-min">Recorded by</th><th className="sticky-action" /></tr></thead>
              <tbody>
                {rows.map((e) => {
                  const isVoid = e.payload.status === 'VOID';
                  return (
                    <tr key={e.id} style={isVoid ? { opacity: 0.6 } : undefined}>
                      <td className="col-min">{e.payload.date}</td>
                      <td><Pill tone={isVoid ? 'bad' : catTone(e.payload.category)}>{isVoid ? 'VOID' : e.payload.category}</Pill></td>
                      <td>{e.payload.paidTo}</td>
                      <td className="col-min muted">{isVoid ? `Voided: ${e.payload.voidReason ?? ''}` : (e.payload.note || '-')}</td>
                      <td className="amt" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', textDecoration: isVoid ? 'line-through' : undefined }}>{rupees(e.payload.amountPaise)}</td>
                      <td className="col-min muted">{e.payload.recordedBy ?? '-'}</td>
                      <td className="sticky-action">
                        {!isVoid && <button className="btn small" onClick={() => open(e)}>Edit</button>}{' '}
                        <button className="btn small" onClick={() => setHistory(e)}>History</button>{' '}
                        {!isVoid && <button className="btn small danger" onClick={() => { setActionError(null); setVoiding(e); }}>Void</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />
          </>
        )}
      </Card>

      {editing && (
        <Modal title={editing === 'new' ? 'Record expense' : 'Edit expense'} onClose={() => setEditing(null)}>
          <form onSubmit={submit}>
            <div className="form-grid">
              <Field label="Date"><input type="date" required max={todayISO()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
              <Field label="Category">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Paid to"><input required minLength={2} maxLength={120} placeholder="Vendor or person" value={form.paidTo} onChange={(e) => setForm({ ...form, paidTo: e.target.value })} /></Field>
              <Field label="Amount (₹)"><input type="number" min="0.01" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
              <Field label="Note (optional)"><input maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
              {editing !== 'new' && <Field label="Reason for the change (required)"><input required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : editing === 'new' ? 'Save expense' : 'Save change'}</button>
            </div>
          </form>
        </Modal>
      )}

      {voiding && (
        <ReasonDialog title="Void this expense?" confirmLabel="Void expense" busy={busy} error={actionError}
          body={<p>The {rupees(voiding.payload.amountPaise)} {voiding.payload.category.toLowerCase()} expense paid to {voiding.payload.paidTo} on {voiding.payload.date} stays in the records, marked void, and stops counting in totals. It cannot be edited afterwards.</p>}
          onConfirm={confirmVoid} onClose={() => setVoiding(null)} />
      )}
      {history && <RevisionHistory ctx={ctx} table="expenses" recordId={history.id} title={`${history.payload.paidTo} ${history.payload.date}`} onClose={() => setHistory(null)} />}
    </div>
  );
}
