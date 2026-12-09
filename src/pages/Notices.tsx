import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Notice, NoticeAudience, NoticeCategory } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';

const CATEGORIES: NoticeCategory[] = ['CIRCULAR', 'URGENT', 'EXAM', 'HOLIDAY', 'EVENT', 'SPORTS'];
const AUDIENCES: { label: string; value: NoticeAudience }[] = [
  { label: 'All', value: 'All School' },
  { label: 'Students', value: 'Students' },
  { label: 'Parents', value: 'Guardians' },
  { label: 'Teachers', value: 'Teachers' },
  { label: 'Class', value: 'Class' },
];

// Older rows may still hold panel-era labels ("All", "Parents").
function storedAudience(value: string): NoticeAudience {
  if (value === 'All') return 'All School';
  if (value === 'Parents') return 'Guardians';
  if (value === 'Teachers' || value === 'Students' || value === 'Guardians' || value === 'Class') return value;
  return 'All School';
}

export default function Notices() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(() => api.listNotices(ctx), [ctx.schoolId, ctx.sessionId]);
  const sectionsQ = useAsync(() => api.listSections(ctx), [ctx.schoolId, ctx.sessionId]);
  const classesQ = useAsync(() => api.listClasses(ctx), [ctx.schoolId, ctx.sessionId]);

  const [editing, setEditing] = useState<Notice | 'new' | null>(null);
  const [form, setForm] = useState<{ title: string; content: string; category: NoticeCategory; audience: NoticeAudience; sectionId: string }>({
    title: '', content: '', category: 'CIRCULAR', audience: 'All School', sectionId: '',
  });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const sections = sectionsQ.data ?? [];
  const classes = classesQ.data ?? [];
  const sectionLabel = (id: string, division: string) => {
    const grade = classes.find((c) => c.id === sections.find((s) => s.id === id)?.class_id)?.grade;
    return grade ? `${grade} - ${division}` : division;
  };
  const sorted = data.slice().sort((a, b) => b.id.localeCompare(a.id));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (form.audience === 'Class' && !form.sectionId) {
      setActionError('Choose the class this notice targets.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await api.saveNotice({
        id: editing === 'new' ? `notice_${Date.now().toString(36)}` : editing.id,
        title: form.title,
        content: form.content,
        category: form.category,
        audience: form.audience,
        sectionId: form.audience === 'Class' ? form.sectionId : null,
        expectedVersion: editing === 'new' ? 0 : (editing.version ?? 0),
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
        <div className="muted" style={{ fontSize: 13 }}>Circulars and announcements published to the school app.</div>
        <div className="spacer" />
        <button className="btn primary" onClick={() => { setForm({ title: '', content: '', category: 'CIRCULAR', audience: 'All School', sectionId: '' }); setActionError(null); setEditing('new'); }}>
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
                      setForm({
                        title: n.payload.title,
                        content: n.payload.content,
                        category: n.payload.category,
                        audience: n.audience ?? storedAudience(n.payload.targetAudience),
                        sectionId: n.section_id ?? '',
                      });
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
                <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as NoticeAudience })}>
                  {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                </select>
              </Field>
            </div>
            {form.audience === 'Class' && (
              <Field label="Class">
                <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })}>
                  <option value="">Choose a class</option>
                  {sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel(s.id, s.division)}</option>)}
                </select>
              </Field>
            )}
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
