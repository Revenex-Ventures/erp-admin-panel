import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { LibraryBook, LibraryLoan } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Pill, Spinner, useAsync } from '../components/ui';
import { ReasonDialog, RevisionHistory } from '../components/RecordTools';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;

const CATEGORIES = ['Fiction', 'Non-Fiction', 'Reference', 'Textbook', 'Comics', 'Periodical', 'Other'];

export default function Library() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const list = usePaged<LibraryBook>((page, search) => api.listPage<LibraryBook>('library_books', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['payload->>title', 'payload->>author', 'payload->>isbn'], order: { column: 'payload->>title' },
  }), [ctx.schoolId, ctx.sessionId], PAGE);
  const data = list.data ? list.rows : null;
  const loading = list.loading && !list.data;
  const error = list.data ? null : list.error;
  const reload = list.reload;
  const [removing, setRemoving] = useState<LibraryBook | null>(null);
  const [history, setHistory] = useState<LibraryBook | null>(null);
  const [loanBook, setLoanBook] = useState<LibraryBook | null>(null);
  const students = useAsync(() => loanBook ? api.listStudents(ctx) : Promise.resolve([]),
    [ctx.schoolId, ctx.sessionId, loanBook?.id]);
  const [loans, setLoans] = useState<LibraryLoan[]>([]);
  const [loanForm, setLoanForm] = useState({ borrowerName: '', studentId: '', dueDate: '', note: '' });
  const [loanLoading, setLoanLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const [editing, setEditing] = useState<LibraryBook | 'new' | null>(null);
  const [form, setForm] = useState({ title: '', author: '', isbn: '', category: 'Fiction', totalCopies: '1', availableCopies: '1', shelfLocation: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load library books'} />;

  const rows = data;

  function open(b: LibraryBook | 'new') {
    setEditing(b);
    setForm(b === 'new'
      ? { title: '', author: '', isbn: '', category: 'Fiction', totalCopies: '1', availableCopies: '1', shelfLocation: '' }
      : {
          title: b.payload.title ?? '', author: b.payload.author ?? '', isbn: b.payload.isbn ?? '',
          category: b.payload.category ?? 'Fiction', totalCopies: String(b.payload.totalCopies ?? 1),
          availableCopies: String(b.payload.availableCopies ?? 0), shelfLocation: b.payload.shelfLocation ?? '',
        });
    setReason('');
    setActionError(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      const title = form.title.trim();
      if (!title) throw new Error('Name the book');
      const total = Math.max(0, Math.floor(Number(form.totalCopies)));
      const available = Math.max(0, Math.floor(Number(form.availableCopies)));
      if (!Number.isFinite(total) || total < 1) throw new Error('Total copies must be at least 1');
      if (!Number.isFinite(available) || available > total) throw new Error('Available copies cannot exceed total copies');
      await api.saveCatalogRecord('library_books', editing === 'new' ? null : editing.id, {
        title, author: form.author.trim(), isbn: form.isbn.trim(), category: form.category,
        totalCopies: total, availableCopies: available, shelfLocation: form.shelfLocation.trim(),
      }, reason.trim());
      setNotice(editing === 'new' ? 'Book added.' : 'Book updated.');
      setEditing(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove(why: string) {
    if (!removing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.deleteCatalogRecord('library_books', removing.id, why);
      setNotice('Book removed. Its details are kept in the history.');
      setRemoving(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openLoans(b: LibraryBook) {
    setLoanBook(b);
    setLoanForm({ borrowerName: '', studentId: '', dueDate: '', note: '' });
    setActionError(null);
    setLoanLoading(true);
    try {
      setLoans(await api.listLibraryLoans(ctx, b.id));
    } catch (err) {
      setActionError((err as Error).message);
      setLoans([]);
    } finally {
      setLoanLoading(false);
    }
  }

  async function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!loanBook) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.issueLibraryBook({
        bookId: loanBook.id,
        borrowerName: loanForm.borrowerName.trim(),
        studentId: loanForm.studentId.trim() || null,
        dueDate: loanForm.dueDate || null,
        note: loanForm.note.trim(),
      });
      setNotice(`Issued copy of "${loanBook.payload.title ?? loanBook.id}" to ${loanForm.borrowerName.trim()}.`);
      setLoanForm({ borrowerName: '', studentId: '', dueDate: '', note: '' });
      setLoans(await api.listLibraryLoans(ctx, loanBook.id));
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReturn(loan: LibraryLoan) {
    if (!loanBook) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.returnLibraryBook(loan.id);
      setNotice(`Returned copy from ${loan.borrower_name}.`);
      setLoans(await api.listLibraryLoans(ctx, loanBook.id));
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
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Title, author or ISBN" /></Field>
        <div className="spacer" />
        <span className="muted" style={{ fontSize: 13 }}>Library catalogue. Issue and return copies below; a book with copies still out cannot be removed.</span>
      </div>
      {notice && <p className="hint" role="status">{notice}</p>}

      <Card title={`Catalogue (${list.total} titles)`} actions={<button className="btn primary" onClick={() => open('new')}>Add book</button>}>
        {rows.length === 0 ? <Empty>No books catalogued.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Title</th><th>Author</th><th>Category</th><th>Shelf</th><th style={{ textAlign: 'right' }}>Available</th><th style={{ textAlign: 'right' }}>Issued total</th><th>Status</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td>{b.payload.title ?? b.id}</td>
                  <td data-label="Author" className="muted">{b.payload.author ?? '-'}</td>
                  <td data-label="Category">{b.payload.category ?? '-'}</td>
                  <td data-label="Shelf" className="muted">{b.payload.shelfLocation ?? '-'}</td>
                  <td data-label="Available" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{b.payload.availableCopies ?? 0}/{b.payload.totalCopies ?? 0}</td>
                  <td data-label="Issued total" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{b.payload.issuedCount ?? 0}</td>
                  <td data-label="Status">{(b.payload.availableCopies ?? 0) === 0 ? <Pill tone="warn">ALL OUT</Pill> : <Pill tone="ok">AVAILABLE</Pill>}</td>
                  <td className="sticky-action"><button className="btn small" onClick={() => openLoans(b)}>Issue / Return</button>{' '}<button className="btn small" onClick={() => open(b)}>Edit</button>{' '}<button className="btn small" onClick={() => setHistory(b)}>History</button>{' '}<button className="btn small danger" onClick={() => { setActionError(null); setRemoving(b); }}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length > 0 && <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />}
      </Card>

      {editing && (
        <Modal title={editing === 'new' ? 'Add book' : `Edit: ${editing.payload.title ?? editing.id}`} onClose={() => setEditing(null)}>
          <form onSubmit={save}>
            <div className="form-grid">
              <Field label="Title"><input maxLength={160} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
              <Field label="Author"><input maxLength={120} value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} /></Field>
              <Field label="ISBN"><input maxLength={20} value={form.isbn} onChange={(e) => setForm({ ...form, isbn: e.target.value })} /></Field>
              <Field label="Category">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Total copies"><input type="number" min={1} required value={form.totalCopies} onChange={(e) => setForm({ ...form, totalCopies: e.target.value })} /></Field>
              <Field label="Available copies"><input type="number" min={0} required value={form.availableCopies} onChange={(e) => setForm({ ...form, availableCopies: e.target.value })} /></Field>
              <Field label="Shelf location"><input maxLength={40} value={form.shelfLocation} onChange={(e) => setForm({ ...form, shelfLocation: e.target.value })} /></Field>
              {editing !== 'new' && <Field label="Reason for the change (optional)"><input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
      {removing && (
        <ReasonDialog title="Remove this book?" confirmLabel="Remove book" busy={busy} error={actionError}
          body={<p>{removing.payload.title} is taken out of the catalogue and the app. Its details stay in the history. Not possible while copies are issued.</p>}
          onConfirm={confirmRemove} onClose={() => setRemoving(null)} />
      )}
      {loanBook && (
        <Modal title={`Issue / Return: ${loanBook.payload.title ?? loanBook.id}`} onClose={() => setLoanBook(null)}>
          <form onSubmit={submitIssue}>
            <div className="form-grid">
              <Field label="Borrower name"><input maxLength={120} required readOnly={!!loanForm.studentId} value={loanForm.borrowerName} onChange={(e) => setLoanForm({ ...loanForm, borrowerName: e.target.value })} placeholder="Student or staff name" /></Field>
              <Field label="Student (optional)">
                <select value={loanForm.studentId} disabled={students.loading || !!students.error}
                  onChange={e => {
                    const student = students.data?.find(s => s.id === e.target.value);
                    setLoanForm({ ...loanForm, studentId: student?.id ?? '', borrowerName: student?.payload.name ?? '' });
                  }}>
                  <option value="">No linked student</option>
                  {students.data?.map(s => <option key={s.id} value={s.id}>
                    {s.payload.name} · {s.payload.admissionNumber} · {s.payload.classGrade}-{s.payload.division}
                  </option>)}
                </select>
              </Field>
              {students.error && <ErrorBox message="Could not load students. Reopen this book to retry." />}
              <Field label="Due date (optional)"><input type="date" value={loanForm.dueDate} onChange={(e) => setLoanForm({ ...loanForm, dueDate: e.target.value })} /></Field>
              <Field label="Note (optional)"><input maxLength={500} value={loanForm.note} onChange={(e) => setLoanForm({ ...loanForm, note: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="submit" className="btn primary" disabled={busy || (loanBook.payload.availableCopies ?? 0) <= 0}>{busy ? 'Saving…' : 'Issue copy'}</button>
            </div>
          </form>
          <div style={{ marginTop: 16 }}>
            {loanLoading ? <Spinner /> : loans.length === 0 ? <Empty>No loan records for this title yet.</Empty> : (
              <table className="data stack-mobile">
                <thead><tr><th>Borrower</th><th>Due</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {loans.map((ln) => (
                    <tr key={ln.id}>
                      <td>{ln.borrower_name}</td>
                      <td className="muted">{ln.due_date ?? '-'}</td>
                      <td><Pill tone={ln.status === 'ISSUED' ? 'warn' : 'ok'}>{ln.status}</Pill></td>
                      <td style={{ textAlign: 'right' }}>
                        {ln.status === 'ISSUED' && <button className="btn small" disabled={busy} onClick={() => handleReturn(ln)}>Mark returned</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setLoanBook(null)}>Close</button>
          </div>
        </Modal>
      )}
      {history && <RevisionHistory ctx={ctx} table="library_books" recordId={history.id} title={history.payload.title ?? history.id} onClose={() => setHistory(null)} />}
    </div>
  );
}
