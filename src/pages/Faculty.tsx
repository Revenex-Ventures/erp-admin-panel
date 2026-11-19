import React, { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Teacher } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Spinner, useAsync } from '../components/ui';

export default function Faculty() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(async () => {
    const [teachers, sections, classes, sectionTeachers] = await Promise.all([
      api.listTeachers(ctx), api.listSections(ctx), api.listClasses(ctx), api.listSectionTeachers(ctx),
    ]);
    return { teachers, sections, classes, sectionTeachers };
  }, [ctx.schoolId, ctx.sessionId]);

  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [form, setForm] = useState({ department: '', designation: '', qualification: '', phone: '', subjects: '', assignedClasses: '', experienceYears: '0' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sectionLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of data?.sections ?? []) {
      const grade = data?.classes.find((c) => c.id === s.class_id)?.grade ?? s.class_id;
      map.set(s.id, `${grade}-${s.division}`);
    }
    return map;
  }, [data]);

  const assignmentsByProfile = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const st of data?.sectionTeachers ?? []) {
      const list = map.get(st.profile_id) ?? [];
      list.push(sectionLabel.get(st.section_id) ?? st.section_id);
      map.set(st.profile_id, list);
    }
    return map;
  }, [data, sectionLabel]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const filtered = data.teachers.filter((t) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return t.payload.name.toLowerCase().includes(q) || t.payload.department.toLowerCase().includes(q) || t.payload.employeeId.toLowerCase().includes(q);
  });

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.updateTeacher(editing, {
        ...editing.payload,
        department: form.department, designation: form.designation, qualification: form.qualification,
        phone: form.phone,
        subjects: form.subjects.split(',').map((s) => s.trim()).filter(Boolean),
        assignedClasses: form.assignedClasses.split(',').map((s) => s.trim()).filter(Boolean),
        experienceYears: parseInt(form.experienceYears, 10) || 0,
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
        <Field inline label="Search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, department or employee ID" />
        </Field>
        <div className="spacer" />
        <div className="muted" style={{ fontSize: 12.5 }}>
          New teacher logins are created under Accounts & access.
        </div>
      </div>

      <Card title={`Teachers (${filtered.length})`}>
        {filtered.length === 0 ? <Empty>No teachers match.</Empty> : (
          <table className="data">
            <thead><tr><th>Name</th><th>Employee ID</th><th>Department</th><th>Subjects</th><th>Sections</th><th /></tr></thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id}>
                  <td>{t.payload.name}<div className="muted" style={{ fontSize: 12 }}>{t.payload.designation}</div></td>
                  <td>{t.payload.employeeId}</td>
                  <td>{t.payload.department}</td>
                  <td>{(t.payload.subjects ?? []).join(', ') || '-'}</td>
                  <td>{(assignmentsByProfile.get(t.profile_id) ?? []).join(', ') || '-'}</td>
                  <td className="right">
                    <button className="btn small" onClick={() => {
                      setEditing(t);
                      setForm({
                        department: t.payload.department, designation: t.payload.designation,
                        qualification: t.payload.qualification, phone: t.payload.phone,
                        subjects: (t.payload.subjects ?? []).join(', '),
                        assignedClasses: (t.payload.assignedClasses ?? []).join(', '),
                        experienceYears: String(t.payload.experienceYears ?? 0),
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
        <Modal title={`Edit ${editing.payload.name}`} onClose={() => setEditing(null)} wide>
          <form onSubmit={submitEdit}>
            <ErrorBox message={actionError} />
            <div className="grid-2">
              <Field label="Department"><input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></Field>
              <Field label="Designation"><input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></Field>
              <Field label="Qualification"><input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} /></Field>
              <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Experience (years)"><input type="number" min="0" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} /></Field>
            </div>
            <Field label="Subjects (comma separated)"><input value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} /></Field>
            <Field label="Classes taught (comma separated, e.g. 10-A, 9-B)"><input value={form.assignedClasses} onChange={(e) => setForm({ ...form, assignedClasses: e.target.value })} /></Field>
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
