import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { SchoolEvent } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';

const CATEGORIES = ['ACADEMIC', 'SPORTS', 'CULTURAL', 'MEETING', 'EXAM', 'HOLIDAY', 'OTHER'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function tone(category: string | undefined): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (category === 'HOLIDAY') return 'warn';
  if (category === 'EXAM') return 'bad';
  if (category === 'SPORTS' || category === 'ACADEMIC') return 'ok';
  return 'neutral';
}

// Events are stored as "dd MMM yyyy" (the Android app's format).
function toStorageDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}
function toInputDate(storage: string | undefined): string {
  const m = (storage ?? '').match(/^(\d{1,2}) (\w{3}) (\d{4})$/);
  if (!m) return '';
  const month = MONTHS.indexOf(m[2]) + 1;
  if (!month) return '';
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
}

export default function Calendar() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listEvents(ctx), [ctx.schoolId, ctx.sessionId]);

  const [editing, setEditing] = useState<SchoolEvent | 'new' | null>(null);
  const [form, setForm] = useState({ title: '', description: '', date: '', time: '', location: '', category: 'ACADEMIC', organizer: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load events'} />;

  const ts = (d?: string) => {
    const m = (d ?? '').match(/^(\d{1,2}) (\w{3}) (\d{4})$/);
    if (!m) return 0;
    return new Date(Number(m[3]), MONTHS.indexOf(m[2]), Number(m[1])).getTime();
  };
  const rows = data.slice().sort((a, b) => ts(a.payload.date) - ts(b.payload.date));

  function open(ev: SchoolEvent | 'new') {
    setEditing(ev);
    setForm(ev === 'new'
      ? { title: '', description: '', date: '', time: '', location: '', category: 'ACADEMIC', organizer: profile!.name }
      : {
          title: ev.payload.title ?? '', description: ev.payload.description ?? '', date: toInputDate(ev.payload.date),
          time: ev.payload.time ?? '', location: ev.payload.location ?? '', category: ev.payload.category ?? 'ACADEMIC',
          organizer: ev.payload.organizer ?? '',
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
      if (!title) throw new Error('Name the event');
      if (!form.date) throw new Error('Pick the event date');
      const id = editing === 'new' ? `evt_${Date.now().toString(36)}` : editing.id;
      await api.saveEvent({
        id, school_id: ctx.schoolId, session_id: ctx.sessionId,
        payload: {
          id, schoolId: ctx.schoolId, title, description: form.description.trim(),
          date: toStorageDate(form.date), time: form.time.trim(), location: form.location.trim(),
          category: form.category, organizer: form.organizer.trim(),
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
          School calendar. Removal is operator-only (the backend grants staff add and edit, not delete).
        </div>
      </div>

      <Card title={`Events (${rows.length})`} actions={<button className="btn primary" onClick={() => open('new')}>Add event</button>}>
        {rows.length === 0 ? <Empty>No events scheduled.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Date</th><th>Event</th><th>Category</th><th>Time</th><th>Location</th><th>Organiser</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td data-label="Date" style={{ whiteSpace: 'nowrap' }}>{e.payload.date ?? '-'}</td>
                  <td>
                    <div>{e.payload.title ?? e.id}</div>
                    {e.payload.description ? <div className="muted" style={{ fontSize: 12 }}>{e.payload.description}</div> : null}
                  </td>
                  <td data-label="Category"><Pill tone={tone(e.payload.category)}>{e.payload.category ?? 'EVENT'}</Pill></td>
                  <td data-label="Time">{e.payload.time ?? '-'}</td>
                  <td data-label="Location">{e.payload.location ?? '-'}</td>
                  <td data-label="Organiser">{e.payload.organizer ?? '-'}</td>
                  <td className="sticky-action"><button className="btn" onClick={() => open(e)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {editing && (
        <Modal title={editing === 'new' ? 'Add event' : `Edit: ${editing.payload.title ?? editing.id}`} onClose={() => setEditing(null)}>
          <form onSubmit={save}>
            <div className="form-grid">
              <Field label="Title"><input maxLength={160} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
              <Field label="Date"><input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
              <Field label="Time"><input maxLength={10} placeholder="e.g. 09:00" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></Field>
              <Field label="Category">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Location"><input maxLength={120} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
              <Field label="Organiser"><input maxLength={80} value={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.value })} /></Field>
              <Field label="Description"><input maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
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
