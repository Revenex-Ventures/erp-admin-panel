import StudentDocuments from '../components/StudentDocuments';
import React, { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Student } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, statusTone, useAsync } from '../components/ui';

const EMPTY_FORM = {
  name: '', admissionNumber: '', rollNumber: '1', dob: '', gender: 'Unspecified',
  bloodGroup: '', parentName: '', parentPhone: '', parentEmail: '', address: '',
  admissionDate: '', feeAmountRupees: '',
};

import AdmissionApplications from '../components/AdmissionApplications';

export default function Admissions() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [tab, setTab] = useState<'applications' | 'students'>('applications');
  const [rosterKey, setRosterKey] = useState(0);
  const refs = useAsync(async () => {
    const [classes, sections] = await Promise.all([api.listClasses(ctx), api.listSections(ctx)]);
    return { classes, sections };
  }, [ctx.schoolId, ctx.sessionId]);
  if (refs.loading) return <Spinner />;
  if (refs.error || !refs.data) return <ErrorBox message={refs.error ?? 'Failed to load'} />;
  return (
    <div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'applications'} className={tab === 'applications' ? 'active' : ''} onClick={() => setTab('applications')}>Applications</button>
        <button role="tab" aria-selected={tab === 'students'} className={tab === 'students' ? 'active' : ''} onClick={() => setTab('students')}>Students</button>
      </div>
      {tab === 'applications'
        ? <AdmissionApplications ctx={ctx} userId={profile!.id} classes={refs.data.classes} sections={refs.data.sections} onEnrolled={() => setRosterKey((k) => k + 1)} />
        : <StudentRoster key={rosterKey} />}
    </div>
  );
}

function StudentRoster() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(async () => {
    const [students, sections, classes] = await Promise.all([
      api.listStudents(ctx), api.listSections(ctx), api.listClasses(ctx),
    ]);
    return { students, sections, classes };
  }, [ctx.schoolId, ctx.sessionId]);

  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [documentsFor, setDocumentsFor] = useState<Student | null>(null);
  const [editing, setEditing] = useState<Student | null>(null);
  const [removing, setRemoving] = useState<Student | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [enrollSection, setEnrollSection] = useState('');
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

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const filtered = data.students.filter((s) => {
    if (sectionFilter && s.section_id !== sectionFilter) return false;
    if (!query) return true;
    const q = query.toLowerCase();
    return s.payload.name.toLowerCase().includes(q) || s.payload.admissionNumber.toLowerCase().includes(q);
  });

  async function submitEnrollment(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollSection) { setActionError('Choose a section for the new student.'); return; }
    setBusy(true);
    setActionError(null);
    try {
      const id = `stu_${Date.now().toString(36)}`;
      const feePaise = Math.round((parseFloat(form.feeAmountRupees) || 0) * 100);
      await api.enrollStudent(enrollSection, id, {
        name: form.name, admissionNumber: form.admissionNumber, rollNumber: form.rollNumber,
        dob: form.dob, gender: form.gender, bloodGroup: form.bloodGroup,
        parentName: form.parentName, parentPhone: form.parentPhone, parentEmail: form.parentEmail,
        address: form.address, admissionDate: form.admissionDate,
      }, feePaise);
      setEnrolling(false);
      setForm({ ...EMPTY_FORM });
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.updateStudent(editing, {
        ...editing.payload,
        name: form.name, admissionNumber: form.admissionNumber,
        dob: form.dob, gender: form.gender, bloodGroup: form.bloodGroup,
        parentName: form.parentName, parentPhone: form.parentPhone, parentEmail: form.parentEmail,
        address: form.address,
      });
      setEditing(null);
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
      await api.removeStudent(removing);
      setRemoving(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const formFields = (onSubmit: (e: React.FormEvent) => void, submitLabel: string, onCancel: () => void, includeFee = false) => (
    <form onSubmit={onSubmit}>
      <ErrorBox message={actionError} />
      <div className="grid-2">
        <Field label="Full name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={3} /></Field>
        <Field label="Admission number"><input value={form.admissionNumber} onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })} required /></Field>
        <Field label="Date of birth"><input value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} placeholder="01 Jan 2015" /></Field>
        <Field label="Gender">
          <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option>Unspecified</option><option>Female</option><option>Male</option><option>Other</option>
          </select>
        </Field>
        <Field label="Blood group"><input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} /></Field>
        <Field label="Admission date"><input value={form.admissionDate} onChange={(e) => setForm({ ...form, admissionDate: e.target.value })} placeholder="01 Apr 2026" /></Field>
        <Field label="Parent name"><input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} /></Field>
        <Field label="Parent phone"><input value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} /></Field>
        <Field label="Parent email"><input type="email" value={form.parentEmail} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} /></Field>
        {includeFee && (
          <Field label="Annual fee (₹, optional)"><input type="number" min="0" step="0.01" value={form.feeAmountRupees} onChange={(e) => setForm({ ...form, feeAmountRupees: e.target.value })} /></Field>
        )}
      </div>
      <Field label="Address"><textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or admission no." />
        </Field>
        <Field inline label="Section">
          <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
            <option value="">All sections</option>
            {data.sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel.get(s.id) ?? s.id}</option>)}
          </select>
        </Field>
        <div className="spacer" />
        <button className="btn primary" onClick={() => { setForm({ ...EMPTY_FORM }); setEnrollSection(data.sections[0]?.id ?? ''); setActionError(null); setEnrolling(true); }}>
          Enroll student
        </button>
      </div>

      <p className="muted">For admission documents, upload files in Applications before enrollment. Quick enrollment skips document collection.</p>
      <Card title={`Students (${filtered.length})`}>
        {filtered.length === 0 ? <Empty>No students match.</Empty> : (
          <table className="data stack-mobile document-list">
            <thead><tr><th>Name</th><th>Admission no.</th><th>Class</th><th>Parent</th><th>Status</th><th /></tr></thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td data-label="Name">{s.payload.name}</td>
                  <td data-label="Admission no.">{s.payload.admissionNumber}</td>
                  <td data-label="Class">{s.payload.classGrade}-{s.payload.division}</td>
                  <td data-label="Parent">{s.payload.parentName}<div className="muted" style={{ fontSize: 12 }}>{s.payload.parentPhone}</div></td>
                  <td data-label="Status"><Pill tone={statusTone(s.payload.status ?? 'ACTIVE')}>{s.payload.status ?? 'ACTIVE'}</Pill></td>
                  <td className="right sticky-action">
                    <button className="btn small" onClick={() => setDocumentsFor(s)}>Documents</button>{' '}
                    <button className="btn small" onClick={() => {
                      setEditing(s);
                      setForm({
                        ...EMPTY_FORM,
                        name: s.payload.name, admissionNumber: s.payload.admissionNumber,
                        dob: s.payload.dob, gender: s.payload.gender, bloodGroup: s.payload.bloodGroup,
                        parentName: s.payload.parentName, parentPhone: s.payload.parentPhone,
                        parentEmail: s.payload.parentEmail, address: s.payload.address,
                      });
                      setActionError(null);
                    }}>Edit</button>{' '}
                    <button className="btn small danger" onClick={() => { setRemoving(s); setActionError(null); }}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {documentsFor && <StudentDocuments ctx={ctx} student={documentsFor} onClose={() => setDocumentsFor(null)} />}
      {enrolling && (
        <Modal title="Enroll a new student" onClose={() => setEnrolling(false)} wide>
          <Field label="Section">
            <select value={enrollSection} onChange={(e) => setEnrollSection(e.target.value)}>
              {data.sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel.get(s.id) ?? s.id}</option>)}
            </select>
          </Field>
          {formFields(submitEnrollment, 'Enroll', () => setEnrolling(false), true)}
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Enrollment runs through the server's validated workflow: the student record is created, an
            optional opening fee record is added, and the office is notified.
          </div>
        </Modal>
      )}

      {editing && (
        <Modal title={`Edit ${editing.payload.name}`} onClose={() => setEditing(null)} wide>
          {formFields(submitEdit, 'Save changes', () => setEditing(null))}
        </Modal>
      )}

      {removing && (
        <Modal title={`Remove ${removing.payload.name}?`} onClose={() => setRemoving(null)}>
          <ErrorBox message={actionError} />
          <p>
            This permanently removes the student record for <strong>{removing.payload.name}</strong> ({removing.payload.admissionNumber}).
            Linked attendance, marks and fee history may remain as records of the past. This cannot be undone.
          </p>
          <div className="actions">
            <button className="btn" onClick={() => setRemoving(null)}>Keep student</button>
            <button className="btn danger" onClick={confirmRemove} disabled={busy}>{busy ? 'Removing…' : 'Remove student'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
