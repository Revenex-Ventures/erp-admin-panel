import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from '../components/ui';

export default function Exams() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const exams = useAsync(() => api.listExams(ctx), [ctx.schoolId, ctx.sessionId]);
  const marks = useAsync(() => api.listMarks(ctx), [ctx.schoolId, ctx.sessionId]);
  const students = useAsync(() => api.listStudents(ctx), [ctx.schoolId, ctx.sessionId]);
  const sections = useAsync(() => api.listSections(ctx), [ctx.schoolId, ctx.sessionId]);
  const classes = useAsync(() => api.listClasses(ctx), [ctx.schoolId, ctx.sessionId]);
  const subjects = useAsync(() => api.listSubjects(ctx), [ctx.schoolId, ctx.sessionId]);

  const [configuring, setConfiguring] = useState(false);
  const [form, setForm] = useState({ sectionId: '', term: '', examName: '', subjectName: '', maxMarks: '100', reason: '' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (exams.loading || marks.loading || students.loading) return <Spinner />;
  if (exams.error || !exams.data) return <ErrorBox message={exams.error ?? 'Failed to load exams'} />;
  if (marks.error || !marks.data) return <ErrorBox message={marks.error ?? 'Failed to load marks'} />;

  const examList = exams.data;
  const markList = marks.data;
  const studentName = new Map((students.data ?? []).map((st) => [st.id, st.payload.name ?? st.id]));
  const classGrade = new Map((classes.data ?? []).map((c) => [c.id, c.grade]));
  const sectionList = sections.data ?? [];
  const subjectList = subjects.data ?? [];
  const published = markList.filter((m) => m.published).length;

  function openConfig() {
    setForm({
      sectionId: sectionList[0]?.id ?? '',
      term: '',
      examName: '',
      subjectName: subjectList[0]?.name ?? '',
      maxMarks: '100',
      reason: '',
    });
    setActionError(null);
    setConfiguring(true);
  }

  async function saveScope(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      const maxVal = Math.floor(Number(form.maxMarks));
      if (!form.sectionId) throw new Error('Select a section');
      if (!form.subjectName) throw new Error('Select a subject');
      if (!Number.isFinite(maxVal) || maxVal < 1 || maxVal > 9999) throw new Error('Max marks must be 1 to 9999');
      const res = await api.configureResultPublicationScope({
        sectionId: form.sectionId,
        term: form.term.trim(),
        examName: form.examName.trim(),
        subjects: [{ subjectName: form.subjectName, maxMarks: maxVal }],
        reason: form.reason.trim(),
      });
      setNotice(`Configured "${res.term}" scope (v${res.version}, ${res.eligible_student_count} active student(s)).`);
      setConfiguring(false);
      exams.reload();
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
          Exam schedules, publication scopes, and gradebook marks. Configure a scope before publishing a new result batch.
        </div>
      </div>
      {notice && <p className="hint" role="status">{notice}</p>}

      <Card
        title={`Exam schedule (${examList.length})`}
        actions={<button className="btn primary" onClick={openConfig}>Configure publication scope</button>}
      >
        {examList.length === 0 ? <Empty>No exams scheduled.</Empty> : (
          <table className="data">
            <thead><tr><th>Exam</th><th>Term</th><th>Class</th><th>Subjects</th></tr></thead>
            <tbody>
              {examList.map((e) => {
                const subjs = (e.payload as { subjects?: { subjectName: string; maxMarks: number }[] }).subjects;
                const subjLabel = Array.isArray(subjs)
                  ? subjs.map((s) => `${s.subjectName} (${s.maxMarks})`).join(', ')
                  : (e.payload.subject ?? '-');
                const termLabel = (e.payload as { term?: string }).term ?? e.payload.examDate ?? '-';
                return (
                  <tr key={e.id}>
                    <td>{e.payload.title ?? e.id}</td>
                    <td>{termLabel}</td>
                    <td>{e.payload.classGrade ?? '-'}{e.payload.division ? ` ${e.payload.division}` : ''}</td>
                    <td>{subjLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card title={`Marks (${markList.length} recorded, ${published} published)`}>
        {markList.length === 0 ? <Empty>No marks recorded.</Empty> : (
          <table className="data">
            <thead><tr><th>Student</th><th>Term</th><th>Subject</th><th style={{ textAlign: 'right' }}>Score</th><th>Status</th></tr></thead>
            <tbody>
              {markList.map((m) => (
                <tr key={m.id}>
                  <td>{studentName.get(m.student_id) ?? m.student_id}</td>
                  <td>{m.term}</td>
                  <td>{m.subject}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{m.obtained}/{m.maximum}</td>
                  <td>{m.published ? <Pill tone="ok">PUBLISHED</Pill> : <Pill tone="warn">PENDING</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {configuring && (
        <Modal title="Configure publication scope" onClose={() => setConfiguring(false)}>
          <form onSubmit={saveScope}>
            <div className="form-grid">
              <Field label="Section">
                <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} required>
                  {sectionList.map((s) => (
                    <option key={s.id} value={s.id}>{classGrade.get(s.class_id) ?? ''}-{s.division}</option>
                  ))}
                </select>
              </Field>
              <Field label="Term / assessment"><input maxLength={80} required value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} placeholder="e.g. AcceptanceTerm" /></Field>
              <Field label="Exam name"><input maxLength={120} required value={form.examName} onChange={(e) => setForm({ ...form, examName: e.target.value })} placeholder="e.g. Term 1 Assessment" /></Field>
              <Field label="Required subject">
                <select value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} required>
                  {subjectList.map((sub) => <option key={sub.id} value={sub.name}>{sub.name}</option>)}
                </select>
              </Field>
              <Field label="Maximum marks"><input type="number" min={1} max={9999} required value={form.maxMarks} onChange={(e) => setForm({ ...form, maxMarks: e.target.value })} /></Field>
              <Field label="Reason (optional)"><input maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setConfiguring(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save scope'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
