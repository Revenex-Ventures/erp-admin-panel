import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { LibraryBook } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';

const CATEGORIES = ['Fiction', 'Non-Fiction', 'Reference', 'Textbook', 'Comics', 'Periodical', 'Other'];

export default function Library() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listLibraryBooks(ctx), [ctx.schoolId, ctx.sessionId]);

  const [editing, setEditing] = useState<LibraryBook | 'new' | null>(null);
  const [form, setForm] = useState({ title: '', author: '', isbn: '', category: 'Fiction', totalCopies: '1', availableCopies: '1', shelfLocation: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load library books'} />;

  const rows = [...data].sort((a, b) => (a.payload.title ?? a.id).localeCompare(b.payload.title ?? b.id));
  const out = rows.filter((b) => (b.payload.availableCopies ?? 0) === 0).length;

  function open(b: LibraryBook | 'new') {
    setEditing(b);
    setForm(b === 'new'
      ? { title: '', author: '', isbn: '', category: 'Fiction', totalCopies: '1', availableCopies: '1', shelfLocation: '' }
      : {
          title: b.payload.title ?? '', author: b.payload.author ?? '', isbn: b.payload.isbn ?? '',
          category: b.payload.category ?? 'Fiction', totalCopies: String(b.payload.totalCopies ?? 1),
          availableCopies: String(b.payload.availableCopies ?? 0), shelfLocation: b.payload.shelfLocation ?? '',
        });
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
      const id = editing === 'new' ? `book_${Date.now().toString(36)}` : editing.id;
      await api.saveLibraryBook({
        id, school_id: ctx.schoolId, session_id: ctx.sessionId,
        payload: {
          id, schoolId: ctx.schoolId, title, author: form.author.trim(), isbn: form.isbn.trim(),
          category: form.category, totalCopies: total, availableCopies: available,
          shelfLocation: form.shelfLocation.trim(),
          issuedCount: editing === 'new' ? 0 : (editing.payload.issuedCount ?? 0),
        },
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
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Library catalogue. Issue/return tracking stays in the app; removal is operator-only (the backend grants staff add and edit, not delete).
        </div>
      </div>

      <Card title={`Catalogue (${rows.length} titles, ${out} fully issued)`} actions={<button className="btn primary" onClick={() => open('new')}>Add book</button>}>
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
                  <td className="sticky-action"><button className="btn" onClick={() => open(b)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
            </div>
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
