import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { PtaMeeting, PtaMember } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';

const MEMBER_ROLES = ['President', 'Vice President', 'Secretary', 'Treasurer', 'Teacher Representative', 'Parent Representative', 'Member'];

export default function Pta() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const members = useAsync(() => api.listPtaMembers(ctx), [ctx.schoolId, ctx.sessionId]);
  const meetings = useAsync(() => api.listPtaMeetings(ctx), [ctx.schoolId, ctx.sessionId]);

  const [editMember, setEditMember] = useState<PtaMember | 'new' | null>(null);
  const [mform, setMform] = useState({ name: '', role: 'Member', phone: '', email: '', note: '' });
  const [editMeeting, setEditMeeting] = useState<PtaMeeting | 'new' | null>(null);
  const [gform, setGform] = useState({ title: '', date: '', agenda: '', minutes: '', status: 'PLANNED' });
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'member' | 'meeting'; id: string; label: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (members.loading || meetings.loading) return <Spinner />;
  if (members.error || meetings.error) return <ErrorBox message={members.error ?? meetings.error ?? 'Failed to load'} />;

  const memberRows = [...(members.data ?? [])].sort((a, b) => a.payload.name.localeCompare(b.payload.name));
  const meetingRows = [...(meetings.data ?? [])].sort((a, b) => (b.payload.date ?? '').localeCompare(a.payload.date ?? ''));
  const fmtDate = (d?: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');

  function openMember(m: PtaMember | 'new') {
    setEditMember(m);
    setMform(m === 'new' ? { name: '', role: 'Member', phone: '', email: '', note: '' } : {
      name: m.payload.name, role: m.payload.role ?? 'Member', phone: m.payload.phone ?? '', email: m.payload.email ?? '', note: m.payload.note ?? '',
    });
    setActionError(null);
  }

  function openMeeting(g: PtaMeeting | 'new') {
    setEditMeeting(g);
    setGform(g === 'new' ? { title: '', date: '', agenda: '', minutes: '', status: 'PLANNED' } : {
      title: g.payload.title, date: g.payload.date ?? '', agenda: g.payload.agenda ?? '', minutes: g.payload.minutes ?? '', status: g.payload.status ?? 'PLANNED',
    });
    setActionError(null);
  }

  async function saveMember(e: React.FormEvent) {
    e.preventDefault();
    if (!editMember) return;
    setBusy(true);
    setActionError(null);
    try {
      const name = mform.name.trim();
      if (!name) throw new Error('Name the member');
      const email = mform.email.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address');
      await api.savePtaMember({
        id: editMember === 'new' ? `ptam_${Date.now().toString(36)}` : editMember.id,
        school_id: ctx.schoolId, session_id: ctx.sessionId,
        payload: { name, role: mform.role, phone: mform.phone.trim(), email, note: mform.note.trim() },
      });
      setEditMember(null);
      members.reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!editMeeting) return;
    setBusy(true);
    setActionError(null);
    try {
      const title = gform.title.trim();
      if (!title) throw new Error('Name the meeting');
      if (!gform.date) throw new Error('Pick the meeting date');
      await api.savePtaMeeting({
        id: editMeeting === 'new' ? `ptag_${Date.now().toString(36)}` : editMeeting.id,
        school_id: ctx.schoolId, session_id: ctx.sessionId,
        payload: { title, date: gform.date, agenda: gform.agenda.trim(), minutes: gform.minutes.trim(), status: gform.status },
      });
      setEditMeeting(null);
      meetings.reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doDelete() {
    if (!confirmDelete) return;
    setBusy(true);
    setActionError(null);
    try {
      if (confirmDelete.kind === 'member') { await api.removePtaMember(ctx, confirmDelete.id); members.reload(); }
      else { await api.removePtaMeeting(ctx, confirmDelete.id); meetings.reload(); }
      setConfirmDelete(null);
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
          Parent-Teacher Association members and meeting records. Record-keeping only: this page never sends messages or invites.
        </div>
        <div className="spacer" />
      </div>

      <Card title={`Members (${memberRows.length})`} actions={<button className="btn primary" onClick={() => openMember('new')}>Add member</button>}>
        {memberRows.length === 0 ? <Empty>No members recorded yet.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Email</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {memberRows.map((m) => (
                <tr key={m.id}>
                  <td>{m.payload.name}</td>
                  <td data-label="Role">{m.payload.role || <span className="muted">Member</span>}</td>
                  <td data-label="Phone">{m.payload.phone || <span className="muted">-</span>}</td>
                  <td data-label="Email">{m.payload.email || <span className="muted">-</span>}</td>
                  <td className="sticky-action" style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn" onClick={() => openMember(m)}>Edit</button>{' '}
                    <button className="btn" onClick={() => setConfirmDelete({ kind: 'member', id: m.id, label: m.payload.name })}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title={`Meetings (${meetingRows.length})`} actions={<button className="btn primary" onClick={() => openMeeting('new')}>Add meeting</button>}>
        {meetingRows.length === 0 ? <Empty>No meetings recorded yet.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Date</th><th>Title</th><th>Agenda</th><th>Minutes</th><th>Status</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {meetingRows.map((g) => (
                <tr key={g.id}>
                  <td data-label="Date" style={{ whiteSpace: 'nowrap' }}>{fmtDate(g.payload.date)}</td>
                  <td>{g.payload.title}</td>
                  <td data-label="Agenda" className="muted">{g.payload.agenda || '-'}</td>
                  <td data-label="Minutes" className="muted">{g.payload.minutes ? 'Recorded' : '-'}</td>
                  <td data-label="Status"><Pill tone={g.payload.status === 'HELD' ? 'ok' : 'warn'}>{g.payload.status ?? 'PLANNED'}</Pill></td>
                  <td className="sticky-action" style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn" onClick={() => openMeeting(g)}>Edit</button>{' '}
                    <button className="btn" onClick={() => setConfirmDelete({ kind: 'meeting', id: g.id, label: g.payload.title })}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {editMember && (
        <Modal title={editMember === 'new' ? 'Add member' : `Edit: ${editMember.payload.name}`} onClose={() => setEditMember(null)}>
          <form onSubmit={saveMember}>
            <div className="form-grid">
              <Field label="Name"><input maxLength={80} required value={mform.name} onChange={(e) => setMform({ ...mform, name: e.target.value })} /></Field>
              <Field label="Role">
                <select value={mform.role} onChange={(e) => setMform({ ...mform, role: e.target.value })}>
                  {MEMBER_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
              <Field label="Phone"><input maxLength={20} value={mform.phone} onChange={(e) => setMform({ ...mform, phone: e.target.value })} /></Field>
              <Field label="Email"><input type="email" maxLength={120} value={mform.email} onChange={(e) => setMform({ ...mform, email: e.target.value })} /></Field>
              <Field label="Note"><input maxLength={200} value={mform.note} onChange={(e) => setMform({ ...mform, note: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditMember(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {editMeeting && (
        <Modal title={editMeeting === 'new' ? 'Add meeting' : `Edit: ${editMeeting.payload.title}`} onClose={() => setEditMeeting(null)}>
          <form onSubmit={saveMeeting}>
            <div className="form-grid">
              <Field label="Title"><input maxLength={120} required value={gform.title} onChange={(e) => setGform({ ...gform, title: e.target.value })} /></Field>
              <Field label="Date"><input type="date" required value={gform.date} onChange={(e) => setGform({ ...gform, date: e.target.value })} /></Field>
              <Field label="Status">
                <select value={gform.status} onChange={(e) => setGform({ ...gform, status: e.target.value })}>
                  <option value="PLANNED">Planned</option>
                  <option value="HELD">Held</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </Field>
              <Field label="Agenda"><input maxLength={300} value={gform.agenda} onChange={(e) => setGform({ ...gform, agenda: e.target.value })} /></Field>
              <Field label="Minutes / notes"><input maxLength={500} value={gform.minutes} onChange={(e) => setGform({ ...gform, minutes: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditMeeting(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Confirm removal" onClose={() => setConfirmDelete(null)}>
          <p>Remove {confirmDelete.kind} "{confirmDelete.label}"? This cannot be undone from the panel.</p>
          {actionError && <ErrorBox message={actionError} />}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
            <button type="button" className="btn danger" disabled={busy} onClick={doDelete}>{busy ? 'Removing…' : 'Remove'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
