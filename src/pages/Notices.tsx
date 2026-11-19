import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Notice, NoticeCategory } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, todayLabel, useAsync } from '../components/ui';

const CATEGORIES: NoticeCategory[] = ['CIRCULAR', 'URGENT', 'EXAM', 'HOLIDAY', 'EVENT', 'SPORTS'];
const AUDIENCES = ['All', 'Students', 'Parents', 'Teachers'];

export default function Notices() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listNotices(ctx), [ctx.schoolId, ctx.sessionId]);

  const [editing, setEditing] = useState<Notice | 'new' | null>(null);
  const [form, setForm] = useState({ title: '', content: '', category: 'CIRCULAR' as NoticeCategory, targetAudience: 'All' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const sorted = data.slice().sort((a, b) => b.id.localeCompare(a.id));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      if (editing === 'new') {
        const id = `notice_${Date.now().toString(36)}`;
        await api.saveNotice(ctx, {
          id, school_id: ctx.schoolId, session_id: ctx.sessionId,
          payload: {
            id, title: form.title, content: form.content, category: form.category,
            publishedDate: todayLabel(), authorName: profile!.name, authorRole: profile!.role,
            targetAudience: form.targetAudience, schoolId: ctx.schoolId, sessionId: ctx.sessionId,
          },
        });
      } else {
        await api.saveNotice(ctx, {
          ...editing,
          payload: { ...editing.payload, title: form.title, content: form.content, category: form.category, targetAudience: form.targetAudience },
        });
      }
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
        <div className="muted" style={{ fontSize: 13 }}>Circulars and announcements published to the school app.</div>
        <div className="spacer" />
        <button className="btn primary" onClick={() => { setForm({ title: '', content: '', category: 'CIRCULAR', targetAudience: 'All' }); setActionError(null); setEditing('new'); }}>
          Publish notice
        </button>
      </div>

      <Card title={`Notices (${data.length})`}>
        {sorted.length === 0 ? <Empty>No notices published yet.</Empty> : (
          <table className="data">
            <thead><tr><th>Title</th><th>Category</th><th>Audience</th><th>Published</th><th>By</th><th /></tr></thead>
            <tbody>
              {sorted.map((n) => (
                <tr key={n.id}>
                  <td>{n.payload.title}</td>
                  <td><Pill tone={n.payload.category === 'URGENT' ? 'bad' : 'neutral'}>{n.payload.category}</Pill></td>
                  <td>{n.payload.targetAudience}</td>
                  <td>{n.payload.publishedDate}</td>
                  <td>{n.payload.authorName}</td>
                  <td className="right">
                    <button className="btn small" onClick={() => {
                      setEditing(n);
                      setForm({ title: n.payload.title, content: n.payload.content, category: n.payload.category, targetAudience: n.payload.targetAudience });
                      setActionError(null);
                    }}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {editing && (
        <Modal title={editing === 'new' ? 'Publish a notice' : 'Edit notice'} onClose={() => setEditing(null)} wide>
          <form onSubmit={submit}>
            <ErrorBox message={actionError} />
            <Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
            <Field label="Content"><textarea rows={5} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} required /></Field>
            <div className="grid-2">
              <Field label="Category">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as NoticeCategory })}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Audience">
                <select value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}>
                  {AUDIENCES.map((a) => <option key={a}>{a}</option>)}
                </select>
              </Field>
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : editing === 'new' ? 'Publish' : 'Save changes'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
